using Microsoft.EntityFrameworkCore;
using Velkora.Workshop.Core.Data;
using Velkora.Workshop.Core.Domain;
using Velkora.Workshop.Core.Rules;

namespace Velkora.Workshop.Core.Services;

public sealed record CreateInvoiceRequest(InvoiceKind Kind, string? OverrideReason, long? ClaimEstimateId = null);

/// <summary>One insurance claim on a job: the estimate that opened it, its insurer, and its invoice once made.</summary>
public sealed record ClaimBill(long EstimateId, string Label, long InsurerId, string Insurer, string ClaimNo, decimal Amount, int PendingLines, long? InvoiceId);

public sealed record InvoiceLineView(string Estimate, Section Section, string Description, decimal Amount, string Report = "");

public sealed record ReceiptView(long Id, string Number, DateOnly Date, decimal Amount, ReceiptMethod Method, string Reference, string ChequeNo,
    string ChequeBank, DateOnly? ChequeDate, ChequeState? ChequeState, uint Version, bool IsAdvance);

public sealed record InvoiceView(long Id, uint Version, string Number, InvoiceKind Kind, DateOnly Date, string Status,
    long JobId, string JobNo, string Province, string PlateNo, string Vehicle, string BillTo, string BillToLine2, string ClaimNo,
    decimal Total, decimal Received, decimal Deducted, decimal Credited, decimal Balance, string PendingOverride,
    IReadOnlyList<InvoiceLineView> Lines, IReadOnlyList<(string Label, decimal Amount)> ByEstimate, decimal CustomerShare, string CustomerName,
    long? OtherInvoiceId, string? OtherInvoiceNumber, decimal? OtherInvoiceTotal,
    IReadOnlyList<ReceiptView> Receipts, IReadOnlyList<(DateOnly Date, decimal Amount, string Reason)> Deductions,
    IReadOnlyList<(string Number, DateOnly Date, decimal Amount, string Reason)> CreditNotes, GarageProfile Garage,
    string CustomerPhone, string CustomerAddress, string Make, string Model, DateTimeOffset IssuedAt, decimal Discount = 0m, decimal Gross = 0m, decimal AboveApproved = 0);

public sealed record InvoiceRow(long Id, string Number, InvoiceKind Kind, DateOnly Date, long JobId, string JobNo, string Province, string PlateNo,
    string BillTo, decimal Total, decimal Balance, string Status, int AgeDays);

public sealed record InvoiceReadiness(bool Insurance, bool HasInsurerInvoice, bool HasCustomerBill, long? InsurerInvoiceId, long? CustomerBillId,
    decimal InsurerAmount, decimal CustomerAmount, int PendingLines, decimal Advances, bool WorkPassedQc = true,
    IReadOnlyList<ClaimBill>? Claims = null, decimal FreeServices = 0m, decimal JobCharges = 0m, int DrPending = 0,
    bool FinishPhotosMissing = false);

public sealed record ReceiptInput(uint Version, decimal Amount, DateOnly Date, ReceiptMethod Method, string? Reference, string? ChequeNo,
    string? ChequeBank, DateOnly? ChequeDate, decimal? Deduction, string? DeductionReason);

public sealed record AdvanceInput(decimal Amount, DateOnly Date, ReceiptMethod Method, string? Reference, string? ChequeNo, string? ChequeBank, DateOnly? ChequeDate);

public sealed record CreditNoteInput(uint Version, decimal Amount, string? Reason);

public enum CashMoveKind { OwnerIn = 1, OwnerOut = 2, CashToBank = 3, BankToCash = 4, CashToPetty = 5, PettyToCash = 6 }

public sealed record PettyCashLine(DateTimeOffset At, string What, decimal In, decimal Out, string By);

/// <summary>Petty cash for one day: what it started with, what was spent and topped up, and how much brings it back to the float.</summary>
public sealed record PettyCashDay(DateOnly Date, decimal Float, decimal Opening, decimal ToppedUp, decimal Spent, decimal Closing, decimal TopUpNeeded,
    decimal CashInHand, IReadOnlyList<PettyCashLine> Lines);
public sealed record CashMoveInput(CashMoveKind Kind, DateOnly Date, decimal Amount, string? Note);

public sealed record ExpenseInput(ExpenseKind Kind, DateOnly Date, string? Category, string? Description, long? EmployeeId, decimal Amount, int PaidFrom,
    long? JobId = null, JobCharge? Charge = null, decimal? BillPrice = null, string? PaidTo = null, string? Reference = null);

public sealed class MoneyService(WorkshopDb db, IClock clock)
{
    public static readonly string[] Categories =
        ["Food and beverage", "Transport", "Repair and maintenance", "Tools and equipment", "Materials and miscellaneous", "Outside services",
         JobFinanceService.CommissionCategory, "Rent and utilities", "Office", "Other"];

    public static string Status(Invoice i) =>
        i.Balance == 0 ? (i.Credited == i.Total && i.Total > 0 ? "Credited" : "Paid") : i.Received + i.Deducted + i.Credited > 0 ? "Part paid" : "Not paid yet";

    private static int Age(DateOnly date, DateOnly today) => today.DayNumber - date.DayNumber;

    // Building an invoice from the approved estimates

    /// <summary>
    /// One amount that can be billed. ClaimId is the estimate that opened the insurance claim it belongs to, or empty for
    /// work the customer pays for in full (a personal or mechanical job, or his own extra work).
    /// </summary>
    private sealed record Billable(string Estimate, long? ClaimId, Section Section, string Description, decimal Insurer, decimal Customer, string Report = "");

    private sealed record ClaimHead(long EstimateId, string Label, long InsurerId, string Insurer, string ClaimNo);

    /// <summary>The insurance claims on a job: the main estimate of an insurance job, then every further claim.</summary>
    private static List<ClaimHead> ClaimsOf(Job job, IReadOnlyDictionary<long, string> insurers)
    {
        var heads = new List<ClaimHead>();
        var main = job.Estimates.FirstOrDefault(e => e.Number == 0);
        if (main is not null && job.JobType == JobType.Insurance && job.InsurerId is { } mi)
            heads.Add(new(main.Id, main.Label, mi, insurers.GetValueOrDefault(mi, ""), job.ClaimNo));
        foreach (var e in job.Estimates.Where(e => e.IsClaim).OrderBy(e => e.Number))
            heads.Add(new(e.Id, e.Label, e.InsurerId!.Value, insurers.GetValueOrDefault(e.InsurerId!.Value, ""), e.ClaimNo));
        return heads;
    }

    /// <summary>The claim an estimate is billed with, or null when the customer pays all of it.</summary>
    private static long? ClaimOf(Job job, Estimate e, List<ClaimHead> claims) => Bills.Of(job, e);

    private async Task<(Job Job, List<Billable> Items, int Pending, List<ClaimHead> Claims, Dictionary<long, int> PendingByClaim)> BillableAsync(long jobId, CancellationToken ct)
    {
        var job = await db.Jobs.AsNoTracking().Include(j => j.Customer).Include(j => j.Insurer).Include(j => j.Vehicle)
            .Include(j => j.Estimates).ThenInclude(e => e.Lines)
            .Include(j => j.Estimates).ThenInclude(e => e.Revisions).ThenInclude(r => r.Decisions)
            .Include(j => j.Estimates).ThenInclude(e => e.Revisions).ThenInclude(r => r.Groups)
            .AsSplitQuery().FirstOrDefaultAsync(j => j.Id == jobId, ct) ?? throw new NotFoundException("Job not found.");
        var pct = (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.DefaultCustomerPercent ?? 50m;
        var insurers = await db.Insurers.AsNoTracking().ToDictionaryAsync(i => i.Id, i => i.Name, ct);
        var claims = ClaimsOf(job, insurers);
        var items = new List<Billable>();
        var pending = 0;
        var byClaim = claims.ToDictionary(c => c.EstimateId, _ => 0);
        foreach (var e in job.Estimates.OrderBy(e => e.Number))
        {
            var s = EstimateService.BuildView(e, pct).Summary;
            var claim = ClaimOf(job, e, claims);
            if (s.RevisionNo is null && !e.PaidByCustomer)
            {
                // Not assessed. Work the customer pays for is billed at the estimate; a claim waits for the assessor.
                if (claim is null)
                    items.AddRange(s.Lines.Where(l => l.EstimateAmount > 0).Select(l => new Billable(e.Label, null, l.Section, l.Description, 0m, l.EstimateAmount)));
                else { pending += s.Lines.Count; byClaim[claim.Value] += s.Lines.Count; }
                continue;
            }
            pending += s.PendingLines;
            if (claim is { } c) byClaim[c] += s.PendingLines;
            foreach (var l in s.Lines.Where(l => l.State == LineState.Approved && l.Insurer + l.Customer > 0))
            {
                // Lines allowed after a dismantle report or a test run are shown apart on the invoice.
                var report = EstimateService.ReportOf(e, l.LineId);
                items.Add(claim is not null ? new Billable(e.Label, claim, l.EffectiveSection, l.Description, l.Insurer, l.Customer, report)
                                            : new Billable(e.Label, null, l.EffectiveSection, l.Description, 0m, l.Insurer + l.Customer, report));
            }
            foreach (var g in s.Groups.Where(g => g.Amount > 0))
            {
                // A group that covers the whole section prints as the section heading. A smaller group names its lines.
                var inGroup = s.Lines.Where(l => g.LineNos.Contains(l.LineNo)).ToList();
                var wholeSection = !s.Lines.Any(l => l.EffectiveSection == g.Section && l.State == LineState.Approved && l.Insurer + l.Customer > 0);
                var desc = wholeSection ? $"{SectionName(g.Section)}, allowed as one amount"
                    : $"{string.Join(", ", inGroup.Select(l => l.Description))}, allowed as one amount";
                items.Add(claim is not null ? new Billable(e.Label, claim, g.Section, desc, g.Amount, 0m) : new Billable(e.Label, null, g.Section, desc, 0m, g.Amount));
            }
        }
        return (job, items, pending, claims, byClaim);
    }

    /// <summary>
    /// DR and TR parts the assessor has not decided after dismantling. No invoice of any kind is made while there are any,
    /// not even by the owner: what he allows changes the bill.
    /// </summary>
    /// <summary>Where the garage asks for them, the finished vehicle's photos must be on the job before it is invoiced.</summary>
    private async Task<bool> FinishPhotosMissingAsync(long jobId, CancellationToken ct) =>
        (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.FinishPhotosBeforeInvoice == true
        && !await db.JobDocuments.AnyAsync(d => d.JobId == jobId && d.DocumentTypeId == DocumentTypes.FinishPhotos && d.DeletedAt == null, ct);

    private static int DrPending(Job job, decimal pct) => job.Estimates.Where(e => e.IsDr)
        .Sum(e => EstimateService.BuildView(e, pct).Summary.Lines.Count(l => l.State is LineState.NotAssessed or LineState.Pending));

    public static string SectionName(Section s) => s switch
    {
        Section.Parts => "Spare parts", Section.Misc => "Miscellaneous", Section.RemoveRefit => "Remove and refit",
        Section.Repair => "Repair", Section.Paint => "Paint", _ => "Mechanical",
    };

    /// <summary>The work is finished when the job has a work order and every section on it is done.</summary>
    private async Task<bool> WorkPassedQcAsync(long jobId, CancellationToken ct)
    {
        var statuses = await db.WorkSections.AsNoTracking().Where(s => s.JobId == jobId).Select(s => s.Status).ToListAsync(ct);
        // QC was removed in 1.1.0: a job can be billed once every section is done.
        return statuses.Count > 0 && statuses.All(s => s >= SectionStatus.Done);
    }

    public async Task<InvoiceReadiness> ReadinessAsync(Actor actor, long jobId, CancellationToken ct = default)
    {
        Permissions.RequireAny(actor.Role, Permissions.InvoiceReaders);
        var (job, items, pending, claims, byClaim) = await BillableAsync(jobId, ct);
        // A repaint is never billed, so nothing is ready to invoice.
        if (job.JobType == JobType.Repaint) items = [];
        var invoices = await db.Invoices.AsNoTracking().Where(i => i.JobId == jobId).ToListAsync(ct);
        var bill = invoices.FirstOrDefault(i => i.Kind == InvoiceKind.Customer);
        var charges = bill is null ? await db.Expenses.AsNoTracking().Where(x => x.JobId == jobId && x.Charge != null && x.Charge != JobCharge.CostOnly && x.InvoiceId == null).ToListAsync(ct) : [];
        var charged = charges.Where(c => c.Charge == JobCharge.ChargeCustomer).Sum(c => c.BillPrice ?? 0m);
        var free = charges.Where(c => c.Charge == JobCharge.FreeService).Sum(c => c.BillPrice ?? 0m);
        var claimBills = claims.Select(c => new ClaimBill(c.EstimateId, c.Label, c.InsurerId, c.Insurer, c.ClaimNo,
            items.Where(i => i.ClaimId == c.EstimateId).Sum(i => i.Insurer), byClaim[c.EstimateId],
            invoices.FirstOrDefault(i => i.Kind == InvoiceKind.Insurer && i.ClaimEstimateId == c.EstimateId)?.Id)).ToList();
        var advances = await db.Receipts.AsNoTracking().Where(r => r.JobId == jobId && r.IsAdvance && r.AppliedToInvoiceId == null && r.ChequeState != ChequeState.Bounced).SumAsync(r => r.Amount, ct);
        var firstInsurer = invoices.Where(i => i.Kind == InvoiceKind.Insurer).OrderBy(i => i.Id).FirstOrDefault();
        return new InvoiceReadiness(claims.Count > 0, firstInsurer is not null, bill is not null, firstInsurer?.Id, bill?.Id,
            claimBills.Sum(c => c.Amount), items.Sum(i => i.Customer) + charged, pending, advances, await WorkPassedQcAsync(jobId, ct),
            claimBills, free, charged, DrPending(job, (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.DefaultCustomerPercent ?? 50m),
            await FinishPhotosMissingAsync(job.Id, ct));
    }

    public async Task<long> CreateInvoiceAsync(Actor actor, long jobId, CreateInvoiceRequest r, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.InvoicesCreate);
        if (!Enum.IsDefined(r.Kind)) throw new BusinessRuleException("kind", "Choose invoice or customer bill.");
        var (job, items, allPending, claims, byClaim) = await BillableAsync(jobId, ct);
        if (job.Status == JobStatus.Cancelled) throw new BusinessRuleException("job", "This job is cancelled.");
        if (job.JobType == JobType.Repaint) throw new BusinessRuleException("kind", "A repaint is the garage's own cost. It is not billed.");
        ClaimHead? claim = null;
        if (r.Kind == InvoiceKind.Insurer)
        {
            if (claims.Count == 0) throw new BusinessRuleException("kind", "This job has no insurance claim. Make a customer bill.");
            claim = r.ClaimEstimateId is { } cid ? claims.FirstOrDefault(c => c.EstimateId == cid) ?? throw new BusinessRuleException("claimEstimateId", "That claim is not on this job.")
                : claims.Count == 1 ? claims[0] : throw new BusinessRuleException("claimEstimateId", "This job has more than one claim. Choose which claim to invoice.");
        }
        var drPending = DrPending(job, (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.DefaultCustomerPercent ?? 50m);
        if (drPending > 0)
            throw new BusinessRuleException("dr", $"{drPending} DR {(drPending == 1 ? "part is" : "parts are")} still waiting for the assessor's decision after dismantling. The invoice can be made once he decides {(drPending == 1 ? "it" : "them")}.");
        if (await FinishPhotosMissingAsync(job.Id, ct))
            throw new BusinessRuleException("finishPhotos", "Upload the photos of the finished vehicle first (Photos tab, Finish photos). The invoice can be made after that.");
        var pending = claim is null ? allPending : byClaim[claim.EstimateId];
        var reason = Text.Optional(r.OverrideReason, "overrideReason", "Reason", 200);
        // What the assessor allows decides the bill, so nobody invoices before every line has his decision.
        if (pending > 0)
            throw new BusinessRuleException("pending", $"{pending} {(pending == 1 ? "line is" : "lines are")} still waiting for the assessor's decision. The invoice can be made once he decides {(pending == 1 ? "it" : "them")}.");
        // Billing comes after the work: every work order section must be done. Only the owner can bill earlier, with a reason.
        var qcPassed = await WorkPassedQcAsync(jobId, ct);
        if (!qcPassed)
        {
            if (!Roles.IsTop(actor.Role)) throw new BusinessRuleException("qc", "The work on this job isn't finished yet. Only the owner can bill before that.");
            if (reason.Length == 0) throw new BusinessRuleException("overrideReason", "The work on this job isn't finished yet. Give the reason for billing now.");
        }
        var lines = (claim is not null
                ? items.Where(i => i.ClaimId == claim.EstimateId).Select(i => (i.Estimate, i.Section, i.Description, Amount: i.Insurer, i.Report))
                : items.Select(i => (i.Estimate, i.Section, i.Description, Amount: i.Customer, i.Report)))
            .Where(i => i.Amount > 0).OrderBy(i => i.Report.Length > 0).ThenBy(i => Array.IndexOf(Order, i.Section)).ThenBy(i => i.Estimate).ToList();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM jobs WHERE id = {jobId} FOR UPDATE", ct);
        // Job expenses for the customer: charged ones at their bill price; free services at their normal price, then taken off.
        var charges = claim is null ? await db.Expenses.FromSqlInterpolated($"SELECT * FROM expenses WHERE job_id = {jobId} AND charge IN ('ChargeCustomer', 'FreeService') AND invoice_id IS NULL ORDER BY id FOR UPDATE").ToListAsync(ct) : [];
        foreach (var x in charges)
            lines.Add((x.Charge == JobCharge.FreeService ? "Free" : "Job", Section.Misc,
                x.Charge == JobCharge.FreeService ? $"{x.Description} (free service)" : x.Description, x.BillPrice ?? 0m, ""));
        var discount = charges.Where(x => x.Charge == JobCharge.FreeService).Sum(x => x.BillPrice ?? 0m);
        // Both go to job charges income at their bill price; the free ones are then taken off as a discount.
        var chargedIncome = charges.Sum(x => x.BillPrice ?? 0m);
        if (lines.Count == 0 || lines.Sum(l => l.Amount) == 0)
            throw new BusinessRuleException("lines", r.Kind == InvoiceKind.Insurer ? "Nothing approved on this claim yet." : "Nothing for the customer to pay on this job.");
        if (claim is not null ? await db.Invoices.AnyAsync(i => i.Kind == InvoiceKind.Insurer && i.ClaimEstimateId == claim.EstimateId, ct)
                              : await db.Invoices.AnyAsync(i => i.JobId == jobId && i.Kind == InvoiceKind.Customer, ct))
            throw new BusinessRuleException("kind", claim is not null ? $"Claim {claim.Label} already has its invoice. Use a credit note to correct it." : "This job already has a customer bill.");
        var today = LocalTime.Today(clock);
        var prefix = r.Kind == InvoiceKind.Insurer ? "INV" : "CB";
        var serial = await Counters.NextAsync(db, $"{prefix}:{today.Year}", ct);
        var inv = new Invoice
        {
            Number = $"{prefix}{today.Year}/{serial:000000}", Kind = r.Kind, JobId = jobId, InsurerId = claim?.InsurerId, ClaimEstimateId = claim?.EstimateId,
            CustomerId = job.CustomerId, Date = today, Total = lines.Sum(l => l.Amount) - discount, Discount = discount, PendingOverride = !qcPassed ? reason : "",
            CreatedAt = clock.Now, CreatedBy = actor.UserId,
            Lines = lines.Select((l, i) => new InvoiceLine { SortOrder = i + 1, Estimate = l.Estimate, Section = l.Section, Description = l.Description, Amount = l.Amount, Report = l.Report }).ToList(),
        };
        db.Invoices.Add(inv);
        await db.SaveChangesAsync(ct);
        var receivable = r.Kind == InvoiceKind.Insurer ? Ledger.InsurerReceivable : Ledger.CustomerReceivable;
        var parts = lines.Where(l => l.Section == Section.Parts).Sum(l => l.Amount);
        var gross = lines.Sum(l => l.Amount);
        Ledger.Post(db, clock, actor, today, $"{inv.Number}, {job.JobNo}", "invoice", inv.Id, jobId,
            Ledger.Dr(receivable, inv.Total), Ledger.Dr(Ledger.Discounts, discount),
            Ledger.Cr(Ledger.PartsIncome, parts), Ledger.Cr(Ledger.ChargesIncome, chargedIncome), Ledger.Cr(Ledger.RepairIncome, gross - parts - chargedIncome));
        foreach (var x in charges) x.InvoiceId = inv.Id;

        // Advances the customer already paid are set against the customer bill.
        if (r.Kind == InvoiceKind.Customer)
        {
            var advances = await db.Receipts.Where(x => x.JobId == jobId && x.IsAdvance && x.AppliedToInvoiceId == null && x.ChequeState != ChequeState.Bounced)
                .OrderBy(x => x.Id).ToListAsync(ct);
            foreach (var a in advances)
            {
                var use = Math.Min(a.Amount, inv.Balance);
                if (use <= 0) break;
                if (use < a.Amount) continue; // An advance larger than what is left stays as an advance, to be refunded or used.
                a.AppliedToInvoiceId = inv.Id;
                inv.Received += use;
                Ledger.Post(db, clock, actor, today, $"Advance {a.Number} set against {inv.Number}", "advance_applied", a.Id, jobId,
                    Ledger.Dr(Ledger.CustomerAdvances, use), Ledger.Cr(Ledger.CustomerReceivable, use));
            }
        }
        Audit.Add(db, clock, actor, "create_invoice", "invoice", inv.Id, after: new { inv.Number, inv.Kind, inv.Total, pending, reason }, jobId: jobId);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return inv.Id;
    }

    private static readonly Section[] Order = [Section.Parts, Section.Misc, Section.RemoveRefit, Section.Repair, Section.Paint, Section.Mechanical];

    public async Task<InvoiceView> GetAsync(Actor actor, long id, CancellationToken ct = default)
    {
        Permissions.RequireAny(actor.Role, Permissions.InvoiceReaders);
        var inv = await db.Invoices.AsNoTracking().Include(i => i.Lines).FirstOrDefaultAsync(i => i.Id == id, ct) ?? throw new NotFoundException("Invoice not found.");
        var job = await db.Jobs.AsNoTracking().Include(j => j.Customer).Include(j => j.Insurer).Include(j => j.Vehicle)
            .Include(j => j.Estimates).ThenInclude(e => e.Revisions).FirstAsync(j => j.Id == inv.JobId, ct);
        // The insurer invoice points to the customer bill of the same job; the customer bill to the first claim's invoice.
        var other = await db.Invoices.AsNoTracking().Where(i => i.JobId == inv.JobId && i.Id != inv.Id && i.Kind != inv.Kind).OrderBy(i => i.Id).FirstOrDefaultAsync(ct);
        var claimEstimate = inv.ClaimEstimateId is { } ce ? job.Estimates.FirstOrDefault(e => e.Id == ce) : null;
        var claimNo = claimEstimate is { IsClaim: true } ? claimEstimate.ClaimNo : job.ClaimNo;
        var insurerName = inv.InsurerId is { } iid ? (await db.Insurers.AsNoTracking().Where(i => i.Id == iid).Select(i => i.Name).FirstOrDefaultAsync(ct)) ?? "" : "";
        var receipts = await db.Receipts.AsNoTracking().Where(r => r.InvoiceId == id || r.AppliedToInvoiceId == id).OrderBy(r => r.Id).ToListAsync(ct);
        var deductions = await db.InsurerDeductions.AsNoTracking().Where(d => d.InvoiceId == id).OrderBy(d => d.Id).ToListAsync(ct);
        var credits = await db.CreditNotes.AsNoTracking().Where(c => c.InvoiceId == id).OrderBy(c => c.Id).ToListAsync(ct);
        var garage = await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct) ?? new GarageProfile();
        var byEstimate = inv.Lines.GroupBy(l => l.Estimate).OrderBy(g => g.Key == "Main" ? "" : g.Key).Select(g =>
        {
            var rev = job.Estimates.FirstOrDefault(e => e.Label == g.Key)?.Revisions.Where(r => r.IsLocked).Select(r => (int?)r.RevisionNo).Max();
            var name = g.Key switch
            {
                "Main" => "Main estimate", "Job" => "Job charges", "Free" => "Free services",
                _ when g.Key.StartsWith("CL") => $"Claim {g.Key}", _ when g.Key.StartsWith('C') => $"Customer's own work {g.Key}", _ => $"Supplementary {g.Key}",
            };
            return ($"{name}{(rev is null ? "" : $", revision {rev}")}", g.Sum(l => l.Amount));
        }).ToList();
        var v = job.Vehicle!;
        var billTo = inv.Kind == InvoiceKind.Insurer ? insurerName : job.Customer!.Name;
        var line2 = inv.Kind == InvoiceKind.Insurer ? (claimNo.Length > 0 ? $"Claim {claimNo}" : "") : job.Customer!.Phone;
        return new InvoiceView(inv.Id, inv.Version, inv.Number, inv.Kind, inv.Date, Status(inv), job.Id, job.JobNo, v.Province, v.PlateNo, $"{v.Make} {v.Model}".Trim(),
            billTo, line2, inv.Kind == InvoiceKind.Insurer ? claimNo : job.ClaimNo, inv.Total, inv.Received, inv.Deducted, inv.Credited, inv.Balance, inv.PendingOverride,
            inv.Lines.OrderBy(l => l.SortOrder).Select(l => new InvoiceLineView(l.Estimate, l.Section, l.Description, l.Amount, l.Report)).ToList(), byEstimate,
            inv.Kind == InvoiceKind.Insurer && other is not null ? other.Total : 0m, job.Customer!.Name, other?.Id, other?.Number, other?.Total,
            receipts.Select(Map).ToList(), deductions.Select(d => (d.Date, d.Amount, d.Reason)).ToList(),
            credits.Select(c => (c.Number, c.Date, c.Amount, c.Reason)).ToList(), garage,
            job.Customer!.Phone, job.Customer.Address, v.Make, v.Model, inv.CreatedAt, inv.Discount, inv.Total + inv.Discount,
            // On a customer bill, what he pays on claim lines is the part above what the assessor approved for the insurer.
            inv.Kind == InvoiceKind.Customer ? inv.Lines.Where(l => l.Estimate is not ("Job" or "Free") && !(l.Estimate.StartsWith('C') && !l.Estimate.StartsWith("CL"))).Sum(l => l.Amount) : 0m);
    }

    private static ReceiptView Map(Receipt r) => new(r.Id, r.Number, r.Date, r.Amount, r.Method, r.Reference, r.ChequeNo, r.ChequeBank, r.ChequeDate, r.ChequeState, r.Version, r.IsAdvance);

    public async Task<IReadOnlyList<InvoiceRow>> ListAsync(Actor actor, string? state, CancellationToken ct = default)
    {
        Permissions.RequireAny(actor.Role, Permissions.InvoiceReaders);
        var list = await db.Invoices.AsNoTracking()
            .Join(db.Jobs, i => i.JobId, j => j.Id, (i, j) => new { i, j.JobNo, j.Vehicle!.Province, j.Vehicle.PlateNo, Insurer = db.Insurers.Where(x => x.Id == i.InsurerId).Select(x => x.Name).FirstOrDefault(), Customer = j.Customer!.Name })
            .OrderByDescending(x => x.i.Id).Take(500).ToListAsync(ct);
        var today = LocalTime.Today(clock);
        var rows = list.Select(x => new InvoiceRow(x.i.Id, x.i.Number, x.i.Kind, x.i.Date, x.i.JobId, x.JobNo, x.Province, x.PlateNo,
            x.i.Kind == InvoiceKind.Insurer ? x.Insurer ?? "" : x.Customer, x.i.Total, x.i.Balance, Status(x.i), Age(x.i.Date, today)));
        return state switch
        {
            "open" => rows.Where(r => r.Balance > 0).ToList(),
            "paid" => rows.Where(r => r.Balance == 0).ToList(),
            _ => rows.ToList(),
        };
    }

    // Money in

    private static int CashAccount(ReceiptMethod m) => m switch
    {
        ReceiptMethod.Cash => Ledger.Cash, ReceiptMethod.Cheque => Ledger.ChequesInHand, _ => Ledger.Bank,
    };

    private Receipt NewReceipt(long jobId, decimal amount, DateOnly date, ReceiptMethod method, string? reference, string? chequeNo, string? chequeBank, DateOnly? chequeDate)
    {
        if (!Enum.IsDefined(method)) throw new BusinessRuleException("method", "Choose how it was paid.");
        if (date > LocalTime.Today(clock)) throw new BusinessRuleException("date", "Date can't be in the future.");
        var r = new Receipt
        {
            JobId = jobId, Date = date, Amount = Money.Round(amount), Method = method, Reference = Text.Optional(reference, "reference", "Reference", 60),
            CreatedAt = clock.Now,
        };
        if (method == ReceiptMethod.Cheque)
        {
            r.ChequeNo = Text.Required(chequeNo, "chequeNo", "Cheque number", 20);
            r.ChequeBank = Text.Required(chequeBank, "chequeBank", "Bank", 60);
            r.ChequeDate = chequeDate ?? throw new BusinessRuleException("chequeDate", "Enter the date on the cheque.");
            r.ChequeState = ChequeState.InHand;
        }
        return r;
    }

    /// <summary>Records money received against an invoice, with any amount the insurer kept back as a deduction.</summary>
    public async Task<long> ReceiveAsync(Actor actor, long invoiceId, ReceiptInput r, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.ReceiptsRecord);
        var amount = Money.Round(r.Amount);
        var deduction = Money.Round(r.Deduction ?? 0m);
        if (amount <= 0 && deduction <= 0) throw new BusinessRuleException("amount", "Enter the amount received.");
        if (amount < 0 || deduction < 0) throw new BusinessRuleException("amount", "Amounts can't be negative.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var inv = await db.Invoices.FromSqlInterpolated($"SELECT *, xmin FROM invoices WHERE id = {invoiceId} FOR UPDATE").FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Invoice not found.");
        if (inv.Version != r.Version) throw new ConflictException("This invoice has just changed. Reload it before recording the payment.");
        if (deduction > 0 && inv.Kind != InvoiceKind.Insurer) throw new BusinessRuleException("deduction", "Deductions are for insurer invoices. Use a credit note for a customer.");
        if (amount + deduction > inv.Balance) throw new BusinessRuleException("amount", $"Only {inv.Balance:N2} is still owed on {inv.Number}.");
        var jobNo = await db.Jobs.Where(j => j.Id == inv.JobId).Select(j => j.JobNo).FirstAsync(ct);
        var receivable = inv.Kind == InvoiceKind.Insurer ? Ledger.InsurerReceivable : Ledger.CustomerReceivable;
        Receipt? rec = null;
        if (amount > 0)
        {
            rec = NewReceipt(inv.JobId, amount, r.Date, r.Method, r.Reference, r.ChequeNo, r.ChequeBank, r.ChequeDate);
            rec.InvoiceId = inv.Id;
            rec.CreatedBy = actor.UserId;
            rec.Number = $"RC{r.Date.Year}/{await Counters.NextAsync(db, $"RC:{r.Date.Year}", ct):000000}";
            db.Receipts.Add(rec);
            inv.Received += amount;
            await db.SaveChangesAsync(ct);
            Ledger.Post(db, clock, actor, r.Date, $"{rec.Number} for {inv.Number}, {jobNo}", "receipt", rec.Id, inv.JobId,
                Ledger.Dr(CashAccount(r.Method), amount), Ledger.Cr(receivable, amount));
        }
        if (deduction > 0)
        {
            var d = new InsurerDeduction { InvoiceId = inv.Id, ReceiptId = rec?.Id, Amount = deduction, Reason = Text.Required(r.DeductionReason, "deductionReason", "Reason for the deduction", 200), Date = r.Date, CreatedAt = clock.Now, CreatedBy = actor.UserId };
            db.InsurerDeductions.Add(d);
            inv.Deducted += deduction;
            await db.SaveChangesAsync(ct);
            Ledger.Post(db, clock, actor, r.Date, $"Insurer deduction on {inv.Number}, {jobNo}", "insurer_deduction", d.Id, inv.JobId,
                Ledger.Dr(Ledger.InsurerDeductions, deduction), Ledger.Cr(Ledger.InsurerReceivable, deduction));
        }
        Audit.Add(db, clock, actor, "receive", "invoice", inv.Id, after: new { amount, r.Method, deduction, r.ChequeNo }, jobId: inv.JobId);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return rec?.Id ?? 0;
    }

    public async Task<long> AdvanceAsync(Actor actor, long jobId, AdvanceInput r, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.ReceiptsRecord);
        if (r.Amount <= 0) throw new BusinessRuleException("amount", "Enter the amount received.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var job = await db.Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == jobId, ct) ?? throw new NotFoundException("Job not found.");
        if (job.Status == JobStatus.Cancelled) throw new BusinessRuleException("job", "This job is cancelled.");
        if (await db.Invoices.AnyAsync(i => i.JobId == jobId && i.Kind == InvoiceKind.Customer, ct))
            throw new BusinessRuleException("job", "This job already has a customer bill. Record the payment against the bill.");
        var rec = NewReceipt(jobId, r.Amount, r.Date, r.Method, r.Reference, r.ChequeNo, r.ChequeBank, r.ChequeDate);
        rec.IsAdvance = true;
        rec.CreatedBy = actor.UserId;
        rec.Number = $"RC{r.Date.Year}/{await Counters.NextAsync(db, $"RC:{r.Date.Year}", ct):000000}";
        db.Receipts.Add(rec);
        await db.SaveChangesAsync(ct);
        Ledger.Post(db, clock, actor, r.Date, $"Advance {rec.Number}, {job.JobNo}", "receipt", rec.Id, jobId,
            Ledger.Dr(CashAccount(r.Method), rec.Amount), Ledger.Cr(Ledger.CustomerAdvances, rec.Amount));
        Audit.Add(db, clock, actor, "advance", "job", jobId, after: new { rec.Number, rec.Amount, r.Method }, jobId: jobId);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return rec.Id;
    }

    /// <summary>A cheque in hand is banked, or comes back. A bounced cheque puts the amount back on what is owed.</summary>
    public async Task ChequeAsync(Actor actor, long receiptId, uint version, ChequeState to, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.ReceiptsRecord);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var rec = await db.Receipts.FromSqlInterpolated($"SELECT *, xmin FROM receipts WHERE id = {receiptId} FOR UPDATE").FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Receipt not found.");
        if (rec.Version != version) throw new ConflictException("This cheque has just changed. Reload the page.");
        if (rec.Method != ReceiptMethod.Cheque) throw new BusinessRuleException("receipt", "This receipt is not a cheque.");
        var today = LocalTime.Today(clock);
        var memo = $"Cheque {rec.ChequeNo}, {rec.ChequeBank}, {rec.Number}";
        if (to == ChequeState.Deposited)
        {
            if (rec.ChequeState != ChequeState.InHand) throw new BusinessRuleException("state", "Only a cheque in hand can be deposited.");
            if (rec.ChequeDate > today) throw new BusinessRuleException("state", $"This cheque is dated {rec.ChequeDate:d MMM yyyy}. It can't be deposited before then.");
            Ledger.Post(db, clock, actor, today, $"Deposited {memo}", "cheque_deposit", rec.Id, rec.JobId, Ledger.Dr(Ledger.Bank, rec.Amount), Ledger.Cr(Ledger.ChequesInHand, rec.Amount));
        }
        else if (to == ChequeState.Bounced)
        {
            if (rec.ChequeState is not (ChequeState.InHand or ChequeState.Deposited)) throw new BusinessRuleException("state", "This cheque has already come back.");
            if (rec.AppliedToInvoiceId is not null) throw new BusinessRuleException("state", "This advance is already set against a customer bill. Record a new payment from the customer instead.");
            var from = rec.ChequeState == ChequeState.Deposited ? Ledger.Bank : Ledger.ChequesInHand;
            int back;
            if (rec.InvoiceId is { } invId)
            {
                var inv = await db.Invoices.FromSqlInterpolated($"SELECT *, xmin FROM invoices WHERE id = {invId} FOR UPDATE").FirstAsync(ct);
                inv.Received -= rec.Amount;
                back = inv.Kind == InvoiceKind.Insurer ? Ledger.InsurerReceivable : Ledger.CustomerReceivable;
            }
            else back = Ledger.CustomerAdvances;
            Ledger.Post(db, clock, actor, today, $"Bounced {memo}", "cheque_bounce", rec.Id, rec.JobId,
                Ledger.Dr(back, rec.Amount), Ledger.Cr(from, rec.Amount));
        }
        else throw new BusinessRuleException("state", "Choose deposit or bounced.");
        rec.ChequeState = to;
        rec.ChequeStateAt = clock.Now;
        Audit.Add(db, clock, actor, to == ChequeState.Deposited ? "cheque_deposited" : "cheque_bounced", "receipt", rec.Id, after: new { rec.ChequeNo, rec.Amount }, jobId: rec.JobId);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    /// <summary>Reduces what is owed on an invoice without changing the invoice. Owner only.</summary>
    public async Task<long> CreditNoteAsync(Actor actor, long invoiceId, CreditNoteInput r, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.CreditNotes);
        var amount = Money.Round(r.Amount);
        if (amount <= 0) throw new BusinessRuleException("amount", "Enter the amount.");
        var reason = Text.Required(r.Reason, "reason", "Reason", 300);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var inv = await db.Invoices.FromSqlInterpolated($"SELECT *, xmin FROM invoices WHERE id = {invoiceId} FOR UPDATE").FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Invoice not found.");
        if (inv.Version != r.Version) throw new ConflictException("This invoice has just changed. Reload it.");
        if (amount > inv.Balance) throw new BusinessRuleException("amount", $"Only {inv.Balance:N2} is still owed on {inv.Number}.");
        var today = LocalTime.Today(clock);
        var cn = new CreditNote { InvoiceId = inv.Id, Date = today, Amount = amount, Reason = reason, CreatedAt = clock.Now, CreatedBy = actor.UserId,
            Number = $"CN{today.Year}/{await Counters.NextAsync(db, $"CN:{today.Year}", ct):000000}" };
        db.CreditNotes.Add(cn);
        inv.Credited += amount;
        await db.SaveChangesAsync(ct);
        Ledger.Post(db, clock, actor, today, $"{cn.Number} on {inv.Number}: {reason}", "credit_note", cn.Id, inv.JobId,
            Ledger.Dr(Ledger.Discounts, amount), Ledger.Cr(inv.Kind == InvoiceKind.Insurer ? Ledger.InsurerReceivable : Ledger.CustomerReceivable, amount));
        Audit.Add(db, clock, actor, "credit_note", "invoice", inv.Id, after: new { cn.Number, amount, reason }, jobId: inv.JobId);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return cn.Id;
    }

    // Money out

    public async Task<IReadOnlyDictionary<long, decimal>> WorkerBalancesAsync(CancellationToken ct) =>
        await db.WorkerEarnings.AsNoTracking().Where(e => e.Amount > e.Paid).GroupBy(e => e.EmployeeId)
            .Select(g => new { g.Key, Due = g.Sum(e => e.Amount - e.Paid) }).ToDictionaryAsync(x => x.Key, x => x.Due, ct);

    /// <summary>
    /// Records money paid out. A worker payment can't be more than he is owed, and is set against his oldest jobs first.
    /// </summary>
    public async Task<long> PayOutAsync(Actor actor, ExpenseInput r, CancellationToken ct = default)
    {
        Permissions.Require(actor.Role, Permission.ExpensesRecord);
        if (!Enum.IsDefined(r.Kind)) throw new BusinessRuleException("kind", "Choose what is being paid.");
        var amount = Money.Round(r.Amount);
        if (amount <= 0) throw new BusinessRuleException("amount", "Enter the amount.");
        if (r.PaidFrom is not (Ledger.Cash or Ledger.Bank or Ledger.PettyCash)) throw new BusinessRuleException("paidFrom", "Choose petty cash, cash or bank.");
        if (r.Date > LocalTime.Today(clock)) throw new BusinessRuleException("date", "Date can't be in the future.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (r.PaidFrom == Ledger.PettyCash)
        {
            // Petty cash can't go below nothing; top it up from cash in hand first.
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7300101)", ct);
            var petty = await db.JournalLines.Where(l => l.AccountCode == Ledger.PettyCash).SumAsync(l => l.Debit - l.Credit, ct);
            if (amount > petty) throw new BusinessRuleException("amount", $"Petty cash has {Math.Max(0, petty):N2}. Top it up from cash in hand first.");
        }
        var e = new Expense { Kind = r.Kind, Date = r.Date, Amount = amount, PaidFrom = r.PaidFrom, CreatedAt = clock.Now, CreatedBy = actor.UserId };
        string name = "";
        if (r.Kind is ExpenseKind.Worker or ExpenseKind.Salary)
        {
            var emp = await db.Employees.AsNoTracking().FirstOrDefaultAsync(x => x.Id == r.EmployeeId, ct) ?? throw new BusinessRuleException("employeeId", "Choose the person.");
            e.EmployeeId = emp.Id;
            name = emp.Name;
            e.Category = r.Kind == ExpenseKind.Worker ? "Worker payments" : "Salaries";
            e.Description = Text.Optional(r.Description, "description", "Note", 200);
        }
        else
        {
            e.Category = Categories.Contains(r.Category) ? r.Category! : throw new BusinessRuleException("category", "Choose a category.");
            e.Description = Text.Required(r.Description, "description", "What was it for", 200);
        }
        e.PaidTo = Text.Optional(r.PaidTo, "paidTo", "Paid to", 100);
        e.Reference = Text.Optional(r.Reference, "reference", "Bill or reference", 60);
        // Commission is the garage's own cost on a job: it is never charged to the customer, and the person paid is named.
        if (e.Category == JobFinanceService.CommissionCategory)
        {
            if (r.JobId is null) throw new BusinessRuleException("jobId", "Choose the job the commission is for.");
            if (r.Charge is not null && r.Charge != JobCharge.CostOnly) throw new BusinessRuleException("charge", "Commission is not charged to the customer. Record it as a job cost only.");
            if (e.PaidTo.Length == 0) throw new BusinessRuleException("paidTo", "Enter who the commission was paid to.");
        }
        Job? job = null;
        if (r.JobId is { } jid)
        {
            // Spent on one job: the cost goes to that job, and the customer is charged, given it free, or not shown it.
            if (r.Kind != ExpenseKind.Expense) throw new BusinessRuleException("jobId", "Only an expense can be linked to a job. Job pay is paid from Worker pay.");
            job = await db.Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == jid, ct) ?? throw new BusinessRuleException("jobId", "Choose the job.");
            if (job.Status == JobStatus.Cancelled) throw new BusinessRuleException("jobId", "That job is cancelled.");
            if (r.Charge is null || !Enum.IsDefined(r.Charge.Value)) throw new BusinessRuleException("charge", "Choose whether the customer pays for it, gets it free, or it is a job cost only.");
            if (job.JobType == JobType.Repaint && r.Charge != JobCharge.CostOnly) throw new BusinessRuleException("charge", "A repaint is not billed. Record it as a job cost only.");
            // Lock the job so a customer bill can't be made at the same moment and miss this charge.
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM jobs WHERE id = {jid} FOR UPDATE", ct);
            var billed = await db.Invoices.AnyAsync(i => i.JobId == jid && i.Kind == InvoiceKind.Customer, ct);
            if (billed && r.Charge != JobCharge.CostOnly)
                throw new BusinessRuleException("charge", "This job's customer bill is already made, so nothing more can go on it. Record this as a job cost only.");
            e.JobId = jid;
            e.Charge = r.Charge;
            if (r.Charge == JobCharge.CostOnly) e.BillPrice = null;
            else
            {
                var price = Money.Round(r.BillPrice ?? amount);
                if (price <= 0 || price > 100_000_000m) throw new BusinessRuleException("billPrice", r.Charge == JobCharge.FreeService ? "Enter the normal price of the service." : "Enter the price on the bill.");
                e.BillPrice = price;
            }
        }
        else if (r.Charge is not null || r.BillPrice is not null) throw new BusinessRuleException("jobId", "Choose the job this was spent on.");
        if (r.Kind == ExpenseKind.Worker)
        {
            var owed = await db.WorkerEarnings.FromSqlInterpolated($"SELECT * FROM worker_earnings WHERE employee_id = {e.EmployeeId} AND amount > paid ORDER BY id FOR UPDATE").ToListAsync(ct);
            var due = owed.Sum(o => o.Amount - o.Paid);
            if (amount > due) throw new BusinessRuleException("amount", due == 0 ? $"{name} is not owed anything from job pay." : $"{name} is owed {due:N2} from job pay. Pay that or less.");
            var left = amount;
            foreach (var o in owed)
            {
                var take = Math.Min(left, o.Amount - o.Paid);
                o.Paid += take;
                left -= take;
                if (left == 0) break;
            }
        }
        db.Expenses.Add(e);
        await db.SaveChangesAsync(ct);
        var debit = r.Kind switch { ExpenseKind.Worker => Ledger.WagesPayable, ExpenseKind.Salary => Ledger.Salaries, _ => job is null ? Ledger.GeneralExpenses : Ledger.JobExpenses };
        Ledger.Post(db, clock, actor, r.Date, r.Kind == ExpenseKind.Expense ? $"{e.Category}: {e.Description}{(job is null ? "" : $", {job.JobNo}")}" : $"{e.Category}, {name}", "expense", e.Id, job?.Id,
            Ledger.Dr(debit, amount), Ledger.Cr(r.PaidFrom, amount));
        Audit.Add(db, clock, actor, "pay_out", "expense", e.Id, after: new { e.Kind, e.Category, e.Description, name, amount, r.PaidFrom, e.JobId, e.Charge, e.BillPrice }, jobId: job?.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return e.Id;
    }

    /// <summary>
    /// Money that moves without being income or a cost: the owner putting money in (also used for opening balances),
    /// the owner taking money out, and cash banked or drawn. Cash in hand and the bank can't be taken below zero here.
    /// </summary>
    public async Task<long> CashMoveAsync(Actor actor, CashMoveInput r, CancellationToken ct = default)
    {
        if (!Enum.IsDefined(r.Kind)) throw new BusinessRuleException("kind", "Choose what kind of move this is.");
        Permissions.Require(actor.Role, r.Kind is CashMoveKind.OwnerIn or CashMoveKind.OwnerOut ? Permission.OwnerMoney : Permission.ExpensesRecord);
        var amount = Money.Round(r.Amount);
        if (amount <= 0) throw new BusinessRuleException("amount", "Enter the amount.");
        if (r.Date > LocalTime.Today(clock)) throw new BusinessRuleException("date", "Date can't be in the future.");
        var note = Text.Optional(r.Note, "note", "Note", 200);
        var (dr, cr, memo) = r.Kind switch
        {
            CashMoveKind.OwnerIn => (Ledger.Cash, Ledger.OwnerCapital, "Owner's money into cash"),
            CashMoveKind.OwnerOut => (Ledger.OwnerCapital, Ledger.Cash, "Owner took cash"),
            CashMoveKind.CashToBank => (Ledger.Bank, Ledger.Cash, "Cash banked"),
            CashMoveKind.CashToPetty => (Ledger.PettyCash, Ledger.Cash, "Petty cash topped up from cash in hand"),
            CashMoveKind.PettyToCash => (Ledger.Cash, Ledger.PettyCash, "Petty cash over the float put back to cash in hand"),
            _ => (Ledger.Cash, Ledger.Bank, "Cash drawn from the bank"),
        };
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // One move at a time, so two people can't both bank the same cash.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7300101)", ct);
        if (cr is Ledger.Cash or Ledger.Bank or Ledger.PettyCash)
        {
            var have = await db.JournalLines.Where(l => l.AccountCode == cr).SumAsync(l => l.Debit - l.Credit, ct);
            var where = cr switch { Ledger.Cash => "Cash in hand", Ledger.PettyCash => "Petty cash", _ => "The bank" };
            if (amount > have) throw new BusinessRuleException("amount", $"{where} has {Math.Max(0, have):N2}.");
        }
        var id = await Counters.NextAsync(db, "CASHMOVE", ct);
        Ledger.Post(db, clock, actor, r.Date, string.IsNullOrEmpty(note) ? memo : $"{memo}: {note}", "cash_move", id, null, Ledger.Dr(dr, amount), Ledger.Cr(cr, amount));
        Audit.Add(db, clock, actor, "cash_move", "cash", id, after: new { r.Kind, amount, r.Date, note });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return id;
    }

    /// <summary>
    /// The day's petty cash. The garage keeps a fixed float; spending comes out of it during the day and it is topped
    /// up from cash in hand back to the float.
    /// </summary>
    public async Task<PettyCashDay> PettyCashAsync(Actor actor, DateOnly? day, CancellationToken ct = default)
    {
        Permissions.RequireAny(actor.Role, Permission.ExpensesRecord, Permission.MoneyView);
        var date = day ?? LocalTime.Today(clock);
        var fl = (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.PettyCashFloat ?? 0m;
        var opening = await db.JournalLines.Where(l => l.AccountCode == Ledger.PettyCash && db.Journal.Any(e => e.Id == l.EntryId && e.Date < date)).SumAsync(l => l.Debit - l.Credit, ct);
        var rows = await db.JournalLines.Where(l => l.AccountCode == Ledger.PettyCash)
            .Join(db.Journal.Where(e => e.Date == date), l => l.EntryId, e => e.Id, (l, e) => new { e.CreatedAt, e.Memo, e.CreatedBy, l.Debit, l.Credit })
            .OrderBy(x => x.CreatedAt).ToListAsync(ct);
        var users = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);
        var inn = rows.Sum(r => r.Debit);
        var outt = rows.Sum(r => r.Credit);
        var closing = opening + inn - outt;
        var cash = await db.JournalLines.Where(l => l.AccountCode == Ledger.Cash).SumAsync(l => l.Debit - l.Credit, ct);
        return new PettyCashDay(date, fl, opening, inn, outt, closing, Math.Max(0, fl - closing), cash,
            rows.Select(r => new PettyCashLine(r.CreatedAt, r.Memo, r.Debit, r.Credit, users.GetValueOrDefault(r.CreatedBy, ""))).ToList());
    }
}
