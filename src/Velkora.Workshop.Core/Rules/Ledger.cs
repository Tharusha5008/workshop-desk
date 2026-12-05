using Velkora.Workshop.Core.Data;
using Velkora.Workshop.Core.Domain;
using Velkora.Workshop.Core.Services;

namespace Velkora.Workshop.Core.Rules;

/// <summary>The chart of accounts and the one way entries are posted.</summary>
public static class Ledger
{
    public const int Cash = 1000, PettyCash = 1005, Bank = 1010, InsurerReceivable = 1100, CustomerReceivable = 1110, ChequesInHand = 1200, Stock = 1300;
    public const int SupplierPayable = 2100, CustomerAdvances = 2200, WagesPayable = 2300, VatPayable = 2400;
    public const int OwnerCapital = 3000;
    public const int RepairIncome = 4000, PartsIncome = 4100, ChargesIncome = 4200, SalvageIncome = 4300;
    public const int PartsCost = 5000, MaterialsCost = 5100, LabourCost = 5200, InsurerDeductions = 5300, Salaries = 5400, Discounts = 5500, JobExpenses = 5600,
        StockAdjustments = 5700, GeneralExpenses = 5900;

    public static readonly (int Code, string Name, AccountType Type)[] Chart =
    [
        (Cash, "Cash", AccountType.Asset), (PettyCash, "Petty cash", AccountType.Asset), (Bank, "Bank", AccountType.Asset),
        (InsurerReceivable, "Due from insurers", AccountType.Asset), (CustomerReceivable, "Due from customers", AccountType.Asset),
        (ChequesInHand, "Cheques in hand", AccountType.Asset), (Stock, "Stock of parts and materials", AccountType.Asset),
        (SupplierPayable, "Due to shops", AccountType.Liability), (CustomerAdvances, "Customer advances", AccountType.Liability),
        (WagesPayable, "Wages owed", AccountType.Liability), (VatPayable, "VAT payable", AccountType.Liability),
        (OwnerCapital, "Owner's capital", AccountType.Equity),
        (RepairIncome, "Repair and labour income", AccountType.Income), (PartsIncome, "Parts income", AccountType.Income),
        (ChargesIncome, "Job charges to customers", AccountType.Income), (SalvageIncome, "Salvage parts sold", AccountType.Income),
        (PartsCost, "Parts cost", AccountType.Expense), (MaterialsCost, "Materials and paint cost", AccountType.Expense),
        (LabourCost, "Job and panel pay", AccountType.Expense), (InsurerDeductions, "Insurer deductions", AccountType.Expense), (Salaries, "Salaries", AccountType.Expense),
        (Discounts, "Discounts and credit notes", AccountType.Expense),
        (JobExpenses, "Job expenses and free services", AccountType.Expense), (StockAdjustments, "Stock count and rate changes", AccountType.Expense),
        (GeneralExpenses, "General expenses", AccountType.Expense),
    ];

    public sealed record Leg(int Account, decimal Debit, decimal Credit, long? SupplierId = null);

    public static Leg Dr(int account, decimal amount, long? supplierId = null) => new(account, Money.Round(amount), 0m, supplierId);
    public static Leg Cr(int account, decimal amount, long? supplierId = null) => new(account, 0m, Money.Round(amount), supplierId);

    /// <summary>Adds a balanced entry to the current unit of work. Throws if debits and credits differ.</summary>
    public static JournalEntry Post(WorkshopDb db, IClock clock, Actor actor, DateOnly date, string memo, string source, long sourceId, long? jobId, params Leg[] legs)
    {
        var used = legs.Where(l => l.Debit != 0 || l.Credit != 0).ToList();
        if (used.Count < 2) throw new InvalidOperationException("A journal entry needs at least two lines.");
        if (used.Any(l => l.Debit < 0 || l.Credit < 0)) throw new InvalidOperationException("Journal amounts can't be negative.");
        if (used.Sum(l => l.Debit) != used.Sum(l => l.Credit)) throw new InvalidOperationException("Journal entry does not balance.");
        var entry = new JournalEntry
        {
            Date = date, Memo = memo.Length > 200 ? memo[..200] : memo, Source = source, SourceId = sourceId, JobId = jobId,
            CreatedAt = clock.Now, CreatedBy = actor.UserId,
            Lines = used.Select(l => new JournalLine { AccountCode = l.Account, Debit = l.Debit, Credit = l.Credit, SupplierId = l.SupplierId }).ToList(),
        };
        db.Journal.Add(entry);
        return entry;
    }
}
