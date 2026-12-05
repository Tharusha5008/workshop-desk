namespace Velkora.Workshop.Core.Domain;

// Entities for one garage database. Money is numeric(14,2), quantities numeric(14,4).

public sealed class GarageProfile
{
    public int Id { get; set; } = 1;
    public string Name { get; set; } = "";
    public string Address { get; set; } = "";
    public string Phones { get; set; } = "";
    public string Email { get; set; } = "";
    public string RegistrationNo { get; set; } = "";
    /// <summary>Customer share on OA lines, in percent. 50 unless the owner changes it.</summary>
    public decimal DefaultCustomerPercent { get; set; } = 50m;
    /// <summary>How far below the approved price purchasing should buy, in percent. 20 unless the owner changes it.</summary>
    public decimal TargetMarginPercent { get; set; } = 20m;
    /// <summary>Short line under the logo on the sign in page, for example "Restore | Repair | Refine".</summary>
    public string SignInTagline { get; set; } = "";
    /// <summary>What the garage does, comma separated, shown under the tagline on the sign in page.</summary>
    public string SignInServices { get; set; } = "";
    /// <summary>The garage's bank account, printed on the letters customers send to their insurer.</summary>
    public string BankAccountName { get; set; } = "";
    public string BankAccountNo { get; set; } = "";
    public string BankName { get; set; } = "";
    public string BankBranch { get; set; } = "";
    /// <summary>Who signs the garage's own letters, for example the delivery order request, and his title.</summary>
    public string LetterSignatory { get; set; } = "";
    public string LetterSignatoryTitle { get; set; } = "";
    /// <summary>First part of the job number, for example GAL in GAL/INS/1250.</summary>
    public string JobNoPrefix { get; set; } = "";
    /// <summary>The cash kept as petty cash. It is topped up from cash in hand back to this amount.</summary>
    public decimal PettyCashFloat { get; set; }
    /// <summary>Technicians sign in to tick their tasks. Off where the workshop manager keeps the work order for them.</summary>
    public bool TechnicianLogins { get; set; } = true;
    /// <summary>No invoice until the finished vehicle's photos are on the job.</summary>
    public bool FinishPhotosBeforeInvoice { get; set; }
    /// <summary>What the painter is paid for each panel he paints. A touch-up counts as half a panel unless set otherwise.</summary>
    public decimal PaintRatePerPanel { get; set; } = 2500m;
    /// <summary>
    /// Parts quotations go to the insurer in the parts dealer's name (Auto Zone Lanka), not the garage's, because the
    /// insurer will not accept a parts price from the garage itself.
    /// </summary>
    public string QuoteName { get; set; } = "";
    public string QuoteAddress { get; set; } = "";
    public string QuotePhone { get; set; } = "";
    public string QuoteEmail { get; set; } = "";
    public string QuoteRegNo { get; set; } = "";
    /// <summary>The line under the table, for example what the dealer sells.</summary>
    public string QuoteFooter { get; set; } = "";
}

public sealed class User
{
    public long Id { get; set; }
    public string Username { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public Role Role { get; set; }
    public string PasswordHash { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public int FailedSignIns { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    /// <summary>Staff member this login belongs to, so a technician sees his own jobs.</summary>
    public long? EmployeeId { get; set; }
}

public sealed class Session
{
    public long Id { get; set; }
    /// <summary>SHA-256 of the cookie token. The token itself is never stored.</summary>
    public byte[] TokenHash { get; set; } = [];
    public long UserId { get; set; }
    public User? User { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string IpAddress { get; set; } = "";
    public string UserAgent { get; set; } = "";
}

public sealed class AuditEntry
{
    public long Id { get; set; }
    public DateTimeOffset At { get; set; }
    public long? UserId { get; set; }
    public string Action { get; set; } = "";
    public string Entity { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string? Before { get; set; }
    public string? After { get; set; }
    /// <summary>Job the action belongs to, for the activity list on the job card.</summary>
    public long? JobId { get; set; }
}

/// <summary>Number series. Next is the next number to hand out.</summary>
public sealed class Counter
{
    public string Key { get; set; } = "";
    public long Next { get; set; }
}

public sealed class Customer
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Address { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Vehicle
{
    public long Id { get; set; }
    public string Province { get; set; } = "";
    public string PlateNo { get; set; } = "";
    /// <summary>Plate with only letters and digits, upper case. Unique.</summary>
    public string PlateKey { get; set; } = "";
    public string Make { get; set; } = "";
    public string Model { get; set; } = "";
    public BodyType BodyType { get; set; }
    public long CustomerId { get; set; }
    public Customer? Customer { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Insurer
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    /// <summary>Postal address for letters, one line per row.</summary>
    public string Address { get; set; } = "";
    public bool IsActive { get; set; } = true;
}

public sealed class Job
{
    public long Id { get; set; }
    public string JobNo { get; set; } = "";
    public JobType JobType { get; set; }
    /// <summary>Set when the owner deleted the job. It is kept for the audit but no longer shown anywhere.</summary>
    public DateTimeOffset? DeletedAt { get; set; }
    public long? DeletedBy { get; set; }
    /// <summary>Insurance, personal and mechanical work on this visit. Always includes the category of JobType (except repaints).</summary>
    public JobCategory Categories { get; set; }
    public JobStatus Status { get; set; } = JobStatus.Open;
    public long CustomerId { get; set; }
    public Customer? Customer { get; set; }
    /// <summary>For a repaint: the job whose paint is being redone.</summary>
    public long? RepaintOfJobId { get; set; }
    public long VehicleId { get; set; }
    public Vehicle? Vehicle { get; set; }
    public BodyType BodyType { get; set; }
    public long? InsurerId { get; set; }
    public Insurer? Insurer { get; set; }
    public string ClaimNo { get; set; } = "";
    public string PolicyNo { get; set; } = "";
    public DateOnly? AccidentDate { get; set; }
    public DateTimeOffset VehicleInAt { get; set; }
    public int? MileageIn { get; set; }
    /// <summary>What the customer says about the vehicle.</summary>
    public string Notes { get; set; } = "";
    public DateOnly? PromisedOn { get; set; }
    /// <summary>Login of the service advisor who looks after the job.</summary>
    public long? AdvisorId { get; set; }
    public string AssessorName { get; set; } = "";

    public bool WorkAllowedBeforeApproval { get; set; }
    /// <summary>The painter's rate per panel on this job, when it differs from the garage's rate.</summary>
    public decimal? PaintRatePerPanel { get; set; }
    public string WorkAllowedBy { get; set; } = "";
    public string WorkAllowedHow { get; set; } = "";
    public DateTimeOffset? WorkAllowedAt { get; set; }
    public long? WorkAllowedRecordedBy { get; set; }
    /// <summary>Someone asked to start work before the assessor's approval; the workshop manager or owner decides.</summary>
    public DateTimeOffset? WorkRequestedAt { get; set; }
    public long? WorkRequestedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public uint Version { get; set; }

    public List<Estimate> Estimates { get; set; } = [];
    public List<PanelMark> Panels { get; set; } = [];
}

/// <summary>Main estimate (Number 0) or a supplementary (Number 1 = S1, 2 = S2 ...).</summary>
public sealed class Estimate
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public Job? Job { get; set; }
    public int Number { get; set; }
    public string EstimateNo { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public uint Version { get; set; }
    public List<EstimateLine> Lines { get; set; } = [];
    public List<Revision> Revisions { get; set; } = [];
    /// <summary>
    /// Work the customer asked for beyond the insurance claim and pays for himself, such as the back of the car when the claim
    /// covers the front. It never goes to the assessor; every line is the customer's.
    /// </summary>
    public bool PaidByCustomer { get; set; }
    /// <summary>
    /// A further insurance claim on the same job, with its own claim form, insurer and invoice. The main estimate is the
    /// first claim and keeps its claim details on the job.
    /// </summary>
    public bool IsClaim { get; set; }
    /// <summary>For a supplementary: the claim it belongs to and is billed with. Empty means the main claim.</summary>
    public long? ClaimEstimateId { get; set; }
    public long? InsurerId { get; set; }
    public string ClaimNo { get; set; } = "";
    public string PolicyNo { get; set; } = "";
    public DateOnly? AccidentDate { get; set; }
    /// <summary>The service advisor who wrote the estimate.</summary>
    public long? AdvisorId { get; set; }
    /// <summary>
    /// The DR supplementary of a claim: spare parts the assessor marked DR or TR, moved here when his revision was locked.
    /// He decides them after dismantling, in this estimate's own revisions.
    /// </summary>
    public bool IsDr { get; set; }

    public string Label => Number == 0 ? "Main" : IsDr ? (ClaimEstimateId is null ? "DR" : $"DR{Number}") : PaidByCustomer ? $"C{Number}" : IsClaim ? $"CL{Number}" : $"S{Number}";
}

public sealed class EstimateLine
{
    public long Id { get; set; }
    public long EstimateId { get; set; }
    public int LineNo { get; set; }
    public Section Section { get; set; }
    public string Description { get; set; } = "";
    public PartBasis Basis { get; set; }
    public decimal Quantity { get; set; } = 1m;
    /// <summary>Estimate amount for the whole line, before the assessor.</summary>
    public decimal Amount { get; set; }
    /// <summary>Paint lines: the panel on the car diagram, or "full" for a full paint. Empty for other lines.</summary>
    public string PanelId { get; set; } = "";
    /// <summary>Paint lines: Paint or TouchUp.</summary>
    public PanelWork? PanelWork { get; set; }
    /// <summary>Marked DR or TR and moved to the claim's DR supplementary. Kept here as history, no longer counted.</summary>
    public bool MovedToDr { get; set; }
    /// <summary>On a DR supplementary: DR or TR, as the assessor marked it.</summary>
    public string Report { get; set; } = "";
    /// <summary>On a DR supplementary: the line it was moved from.</summary>
    public long? SourceLineId { get; set; }
    /// <summary>Changes with every save, so two people editing the same line can't overwrite each other.</summary>
    public uint Version { get; set; }
}

public sealed class Revision
{
    public long Id { get; set; }
    public long EstimateId { get; set; }
    public int RevisionNo { get; set; }
    public DateOnly VisitDate { get; set; }
    public string AssessorName { get; set; } = "";
    public string Pen { get; set; } = "";
    public string Notes { get; set; } = "";
    public bool IsLocked { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset? LockedAt { get; set; }
    public long? LockedBy { get; set; }
    public uint Version { get; set; }
    public List<RevisionDecision> Decisions { get; set; } = [];
    public List<RevisionGroup> Groups { get; set; } = [];
}

public sealed class RevisionDecision
{
    public long Id { get; set; }
    public long RevisionId { get; set; }
    public long LineId { get; set; }
    public AssessorCode Code { get; set; }
    public PartBasis Basis { get; set; }
    public decimal? AllowedAmount { get; set; }
    public Section? MovedToSection { get; set; }
    public string? GroupLabel { get; set; }
    public int? RefLineNo { get; set; }
    public decimal? CustomerPercent { get; set; }
    public string Remark { get; set; } = "";
    /// <summary>For a part: the shop the assessor named when he allowed the price, and its phone. The garage buys there or cheaper.</summary>
    public string PriceShop { get; set; } = "";
    public string PriceShopPhone { get; set; } = "";
}

public sealed class RevisionGroup
{
    public long Id { get; set; }
    public long RevisionId { get; set; }
    public string Label { get; set; } = "";
    public decimal AllowedAmount { get; set; }
}

public sealed class PanelMark
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public string PanelId { get; set; } = "";
    public PanelWork Work { get; set; }
}

public sealed class GarageLogo
{
    public int Id { get; set; } = 1;
    public string ContentType { get; set; } = "";
    public byte[] Bytes { get; set; } = [];
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class Employee
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public Trade Trade { get; set; }
    public string Phone { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>Painter pay per painted panel, by body type.</summary>
/// <summary>What the painter is paid for one panel, set by the workshop manager. One rate for both sides (fender LH and RH share "fender").</summary>
public sealed class PanelRate
{
    public string PanelType { get; set; } = "";
    public decimal PaintRate { get; set; }
    public decimal TouchUpRate { get; set; }
}

public sealed class WorkOrderSection
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public WorkSection Section { get; set; }
    public SectionStatus Status { get; set; } = SectionStatus.NotStarted;
    public string Notes { get; set; } = "";
    /// <summary>Amount the workshop manager allows for this section's work, shared between the people on it.</summary>
    public decimal? JobAmount { get; set; }
    /// <summary>Denting: whether the car went on the jig. Kept as on the garage's paper work order.</summary>
    public bool? JigMounting { get; set; }
    /// <summary>Painting: the booth line up, as written on the paper work order.</summary>
    public string BoothLineUp { get; set; } = "";
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? DoneAt { get; set; }
    public DateTimeOffset? QcAt { get; set; }
    public long? QcBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public uint Version { get; set; }
    public List<WorkAssignment> Assignments { get; set; } = [];
    public List<WorkTaskDone> TasksDone { get; set; } = [];
}

/// <summary>A ticked item on a work order section. Items come from the approved estimate and the car diagram.</summary>
public sealed class WorkTaskDone
{
    public long Id { get; set; }
    public long SectionId { get; set; }
    public string TaskKey { get; set; } = "";
    public DateTimeOffset DoneAt { get; set; }
    public long DoneBy { get; set; }
}

public sealed class WorkAssignment
{
    public long Id { get; set; }
    public long SectionId { get; set; }
    public long EmployeeId { get; set; }
    public Employee? Employee { get; set; }
    /// <summary>Share of the job amount when two people do one job. All shares in a section add up to 100.</summary>
    public decimal SharePercent { get; set; } = 100m;
    /// <summary>The labour amount the workshop manager gives this person for the section. The section amount is their sum.</summary>
    public decimal? Amount { get; set; }
}

/// <summary>A kind of document kept on a job, with the job types it is required for.</summary>
public sealed class DocumentType
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public bool RequiredInsurance { get; set; }
    public bool RequiredPersonal { get; set; }
    public bool RequiredMechanical { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;

    public bool RequiredFor(JobType t) => t switch
    {
        JobType.Insurance => RequiredInsurance, JobType.Personal => RequiredPersonal, _ => RequiredMechanical,
    };

    /// <summary>Required when any kind of work on the job needs it.</summary>
    public bool RequiredFor(Job job) => RequiredFor(job.JobType)
        || (job.Categories.HasFlag(JobCategory.Insurance) && RequiredInsurance)
        || (job.Categories.HasFlag(JobCategory.Personal) && RequiredPersonal)
        || (job.Categories.HasFlag(JobCategory.Mechanical) && RequiredMechanical);
}

public sealed class JobDocument
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public int DocumentTypeId { get; set; }
    public DocumentType? DocumentType { get; set; }
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    /// <summary>SHA-256 of the file, lower case hex. The office PC copy is checked against it.</summary>
    public string Sha256 { get; set; } = "";
    public string StorageKey { get; set; } = "";
    public string Note { get; set; } = "";
    public long UploadedBy { get; set; }
    public DateTimeOffset UploadedAt { get; set; }
    public DateTimeOffset? PcCopiedAt { get; set; }
    public long? PcCopiedByDevice { get; set; }
    public DateTimeOffset? RemovedFromServerAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public long? DeletedBy { get; set; }
    public string DeleteReason { get; set; } = "";
    /// <summary>Signed assessor sheet: the assessor visit (revision) it belongs to.</summary>
    public long? RevisionId { get; set; }
    /// <summary>The earlier copy this one replaces. The earlier copy is kept, marked replaced.</summary>
    public long? ReplacesId { get; set; }
    public DateTimeOffset? ReplacedAt { get; set; }
}

public sealed class InventoryItem
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public enum InventoryState { Present = 1, Missing = 2, NotApplicable = 3 }

/// <summary>What was in and on the vehicle when it came in.</summary>
public sealed class VehicleInventory
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public string FuelLevel { get; set; } = "";
    public int? Mileage { get; set; }
    public string Remarks { get; set; } = "";
    public long CheckedBy { get; set; }
    public DateTimeOffset CheckedAt { get; set; }
    public uint Version { get; set; }
    public List<VehicleInventoryLine> Lines { get; set; } = [];
}

public sealed class VehicleInventoryLine
{
    public long Id { get; set; }
    public long InventoryId { get; set; }
    public string ItemName { get; set; } = "";
    public InventoryState State { get; set; }
    public int? Quantity { get; set; }
    public string Note { get; set; } = "";
}

/// <summary>An office PC allowed to download documents for the local copy.</summary>
public sealed class BackupDevice
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public byte[] KeyHash { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }
    public DateTimeOffset? LastCopyAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}

public sealed class Supplier
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Address { get; set; } = "";
    /// <summary>Days of credit the shop gives. Sets the due date of credit bills.</summary>
    public int CreditDays { get; set; } = 30;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>A shop's price for one part line, collected before the quotation goes to the insurer.</summary>
public sealed class PartQuote
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public long LineId { get; set; }
    public long SupplierId { get; set; }
    public decimal Price { get; set; }
    public DateTimeOffset QuotedAt { get; set; }
    public long CreatedBy { get; set; }
}

/// <summary>
/// The garage's spare parts quotation sent to the assessor, for the parts he marked to be bought. He checks the prices
/// with shops he knows and allows a price for each part; that comes back as a new assessor revision.
/// </summary>
public sealed class PartQuotation
{
    public long Id { get; set; }
    public long JobId { get; set; }
    /// <summary>1, 2, 3 on the job.</summary>
    public int No { get; set; }
    /// <summary>The dealer's own quotation number, running across all jobs, for example 4019.</summary>
    public int? QuoteNo { get; set; }
    public DateOnly SentOn { get; set; }
    public string Notes { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public List<PartQuotationLine> Lines { get; set; } = [];
}

public sealed class PartQuotationLine
{
    public long Id { get; set; }
    public long QuotationId { get; set; }
    public long LineId { get; set; }
    public decimal Price { get; set; }
    /// <summary>The shop the garage's price was checked with, printed as the reference. May be empty.</summary>
    public string ReferenceShop { get; set; } = "";
}

/// <summary>What the garage did about one approved part line: where the assessor checked the price, and the bill it was bought on.</summary>
public sealed class PartPurchase
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public long LineId { get; set; }
    public string PriceCheckedFrom { get; set; } = "";
    public long? BillLineId { get; set; }
    public uint Version { get; set; }
}

/// <summary>A purchase order to a shop for parts of one job, for shops that ask for one before they give the parts.</summary>
public sealed class PurchaseOrder
{
    public long Id { get; set; }
    public string OrderNo { get; set; } = "";
    public long JobId { get; set; }
    public long SupplierId { get; set; }
    public DateOnly Date { get; set; }
    public string Notes { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public List<PurchaseOrderLine> Lines { get; set; } = [];
}

public sealed class PurchaseOrderLine
{
    public long Id { get; set; }
    public long OrderId { get; set; }
    public long LineId { get; set; }
    public string Description { get; set; } = "";
    public decimal Quantity { get; set; }
    public decimal Price { get; set; }
}

public enum PaymentTerms { Cash = 1, Credit = 2 }
public enum PayMethod { Cash = 1, Bank = 2, Cheque = 3 }

/// <summary>A shop's bill. The bill number is unique for each shop, so the same bill can't be entered twice.</summary>
public sealed class SupplierBill
{
    public long Id { get; set; }
    public long SupplierId { get; set; }
    public Supplier? Supplier { get; set; }
    public string BillNo { get; set; } = "";
    /// <summary>Bill number in upper case without spaces, dashes or dots. The duplicate guard uses this.</summary>
    public string BillKey { get; set; } = "";
    /// <summary>Job the bill was for. Empty for stock bought for the stores.</summary>
    public long? JobId { get; set; }
    public DateOnly BillDate { get; set; }
    public PaymentTerms Terms { get; set; }
    public DateOnly? DueDate { get; set; }
    public decimal Total { get; set; }
    public decimal Paid { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    /// <summary>A cancelled bill stays on record. Its entries are reversed and its parts can be bought again.</summary>
    public DateTimeOffset? CancelledAt { get; set; }
    public long? CancelledBy { get; set; }
    public string CancelReason { get; set; } = "";
    public uint Version { get; set; }
    public List<SupplierBillLine> Lines { get; set; } = [];
}

public sealed class SupplierBillLine
{
    public long Id { get; set; }
    public long BillId { get; set; }
    public long? LineId { get; set; }
    public string Description { get; set; } = "";
    public decimal Amount { get; set; }
    /// <summary>Stock item and quantity for stores bills. Empty for a job's spare part.</summary>
    public long? StockItemId { get; set; }
    public decimal? Quantity { get; set; }
    public DateTimeOffset? ReceivedAt { get; set; }
    public long? ReceivedBy { get; set; }
    public DateTimeOffset? AllocatedAt { get; set; }
    public long? AllocatedBy { get; set; }
}

public sealed class SupplierPayment
{
    public long Id { get; set; }
    public long SupplierId { get; set; }
    public long BillId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly PaidOn { get; set; }
    public PayMethod Method { get; set; }
    public string Reference { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
}

public enum AccountType { Asset = 1, Liability = 2, Income = 3, Expense = 4, Equity = 5 }

public sealed class Account
{
    public int Code { get; set; }
    public string Name { get; set; } = "";
    public AccountType Type { get; set; }
    public bool IsSystem { get; set; }
}

/// <summary>A balanced double entry. Entries are never edited; a mistake is put right with a reversing entry.</summary>
public sealed class JournalEntry
{
    public long Id { get; set; }
    public DateOnly Date { get; set; }
    public string Memo { get; set; } = "";
    public string Source { get; set; } = "";
    public long SourceId { get; set; }
    public long? JobId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public List<JournalLine> Lines { get; set; } = [];
}

public sealed class JournalLine
{
    public long Id { get; set; }
    public long EntryId { get; set; }
    public int AccountCode { get; set; }
    public decimal Debit { get; set; }
    public decimal Credit { get; set; }
    public long? SupplierId { get; set; }
}

public enum StockCategory { Paint = 1, Consumables = 2, Mechanical = 3, Parts = 4, Other = 5 }
public enum MovementType { Opening = 1, Received = 2, Issue = 3, Return = 4, Adjustment = 5, PaintMix = 6, RateChange = 7 }

/// <summary>Something the stores keep. Quantity and average cost are kept in step with the movements, inside the same transaction.</summary>
public sealed class StockItem
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public StockCategory Category { get; set; }
    public string Unit { get; set; } = "";
    public decimal ReorderLevel { get; set; }
    public decimal QtyOnHand { get; set; }
    public decimal AvgCost { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public uint Version { get; set; }
}

public sealed class StockMovement
{
    public long Id { get; set; }
    public long ItemId { get; set; }
    public MovementType Type { get; set; }
    /// <summary>Positive in, negative out.</summary>
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal Value { get; set; }
    public long? JobId { get; set; }
    public WorkSection? Section { get; set; }
    public string Reference { get; set; } = "";
    public string Note { get; set; } = "";
    /// <summary>Added when the costing sheet was handed over, not issued during the work.</summary>
    public bool AtHandover { get; set; }
    public DateTimeOffset At { get; set; }
    public long By { get; set; }
}

public enum RequestState { Waiting = 1, Held = 2, Issued = 3, Refused = 4 }

/// <summary>A request for material from the workshop. Extra requests need the workshop manager's approval before issue.</summary>
public sealed class MaterialRequest
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public WorkSection Section { get; set; }
    public long ItemId { get; set; }
    public decimal Quantity { get; set; }
    public bool Extra { get; set; }
    public string Reason { get; set; } = "";
    public long? EmployeeId { get; set; }
    public RequestState State { get; set; } = RequestState.Waiting;
    public long? ApprovedBy { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public long? MovementId { get; set; }
    public string StoreNote { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public uint Version { get; set; }
}

public sealed class PaintMachine
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    /// <summary>Charge per gram mixed, for the use of the machine.</summary>
    public decimal ChargePerGram { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>A base paint on a machine. Its stock is a stock item counted in kg.</summary>
public sealed class PaintBase
{
    public long Id { get; set; }
    public long MachineId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public decimal PricePerKg { get; set; }
    public DateOnly PriceFrom { get; set; }
    public string Swatch { get; set; } = "";
    public long StockItemId { get; set; }
    public StockItem? StockItem { get; set; }
}

public sealed class PaintFormula
{
    public long Id { get; set; }
    public long MachineId { get; set; }
    public string ColourCode { get; set; } = "";
    public string ColourKey { get; set; } = "";
    public string Name { get; set; } = "";
    public string Variant { get; set; } = "";
    public DateTimeOffset ImportedAt { get; set; }
    public List<PaintFormulaLine> Lines { get; set; } = [];
}

public sealed class PaintFormulaLine
{
    public long Id { get; set; }
    public long FormulaId { get; set; }
    public long BaseId { get; set; }
    /// <summary>Grams of this base in 1000 g of the colour.</summary>
    public decimal GramsPer1000 { get; set; }
}

/// <summary>A paint mix for a job. Prices are copied in, so old jobs keep the price used at the time.</summary>
public sealed class PaintMix
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public long MachineId { get; set; }
    public long FormulaId { get; set; }
    public string ColourCode { get; set; } = "";
    public string ColourName { get; set; } = "";
    public decimal Grams { get; set; }
    public decimal BaseCost { get; set; }
    public decimal ChargePerGram { get; set; }
    public decimal MachineCharge { get; set; }
    public decimal Total { get; set; }
    public bool AtHandover { get; set; }
    public DateTimeOffset At { get; set; }
    public long By { get; set; }
    public List<PaintMixLine> Lines { get; set; } = [];
}

public sealed class PaintMixLine
{
    public long Id { get; set; }
    public long MixId { get; set; }
    public long BaseId { get; set; }
    public decimal Grams { get; set; }
    public decimal PricePerKg { get; set; }
    public decimal Cost { get; set; }
}

/// <summary>The job's costing sheet: handed to stores by the workshop manager, then allocated by the store keeper.</summary>
/// <summary>
/// The garage's paper costing sheet for one job. It is printed with the work order, filled by hand in the workshop,
/// typed in by the front desk (quantities only, rates come from stores) and then checked and locked.
/// Locking takes the materials out of stock, allocates the parts and writes each worker's pay.
/// </summary>
public sealed class CostingSheet
{
    public long JobId { get; set; }
    /// <summary>Last time the front desk saved what is on the paper.</summary>
    public DateTimeOffset? EnteredAt { get; set; }
    public long? EnteredBy { get; set; }
    public bool SignedByStoreKeeper { get; set; }
    public bool SignedByWorkshopManager { get; set; }
    public string Note { get; set; } = "";
    /// <summary>Checked against the paper and locked.</summary>
    public DateTimeOffset? AllocatedAt { get; set; }
    public long? AllocatedBy { get; set; }
    public uint Version { get; set; }
}

/// <summary>One printed row of the costing sheet, in the garage's own order. Kept in Settings so a row can be added without a new version.</summary>
public sealed class CostSheetRow
{
    public long Id { get; set; }
    public CostSheetPart Part { get; set; }
    public string Label { get; set; } = "";
    /// <summary>The grit or size printed beside the label, such as 320 or 40 / 60.</summary>
    public string Detail { get; set; } = "";
    public CostRowKind Kind { get; set; }
    /// <summary>The stores item whose rate and stock this row uses. Paint and charge rows have none.</summary>
    public long? StockItemId { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>What was written on a job's costing sheet for one row, or an extra line added under a part.</summary>
public sealed class CostSheetEntry
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public long? RowId { get; set; }
    public CostSheetPart Part { get; set; }
    public CostRowKind Kind { get; set; }
    public long? StockItemId { get; set; }
    /// <summary>Paint rows: the colour code written in the CODE column.</summary>
    public string ColourCode { get; set; } = "";
    /// <summary>Stock rows: units of the item. Paint rows: grams.</summary>
    public decimal Quantity { get; set; }
    /// <summary>Charge rows only (wheel alignment, AC re-gas): the amount on the shop's bill.</summary>
    public decimal? Amount { get; set; }
    public long? SupplierId { get; set; }
    public string BillNo { get; set; } = "";
    public PaymentTerms? Terms { get; set; }
    public string Note { get; set; } = "";
}

/// <summary>Labour written on the costing sheet: denting and tinkering, mechanical work, parts fitting. The workshop manager decides the amount.</summary>
/// <summary>
/// Labour the accountant enters from the workshop manager's paper: who did the work, on which bill, and what he is paid.
/// Painting is not entered here; it comes from the panels painted on each bill and the rate per panel.
/// </summary>
public sealed class LabourLine
{
    public long Id { get; set; }
    public long JobId { get; set; }
    public WorkSection Section { get; set; }
    public string Description { get; set; } = "";
    public decimal Amount { get; set; }
    /// <summary>The bill this work belongs to: the claim's head estimate, or empty for the customer's bill.</summary>
    public long? ClaimEstimateId { get; set; }
    /// <summary>Who is paid. Empty only on lines entered before 1.5.0.</summary>
    public long? EmployeeId { get; set; }
}

/// <summary>How many panels a paint line counts for the painter's pay, when it differs from the usual (1, or ½ for a touch-up).</summary>
public sealed class PaintPanelCount
{
    public long LineId { get; set; }
    public long JobId { get; set; }
    public decimal Panels { get; set; }
}

/// <summary>What a worker earned on a job, owed until paid through wages. Written when the costing sheet is allocated.</summary>
public sealed class WorkerEarning
{
    public long Id { get; set; }
    public long EmployeeId { get; set; }
    public long JobId { get; set; }
    public WorkSection Section { get; set; }
    public decimal Amount { get; set; }
    public decimal Paid { get; set; }
    public DateTimeOffset At { get; set; }
}

public enum InvoiceKind { Insurer = 1, Customer = 2 }

/// <summary>An insurer invoice (INV) or customer bill (CB). Never edited after it is issued: mistakes go through a credit note.</summary>
public sealed class Invoice
{
    public long Id { get; set; }
    public string Number { get; set; } = "";
    public InvoiceKind Kind { get; set; }
    public long JobId { get; set; }
    public long? InsurerId { get; set; }
    public long CustomerId { get; set; }
    public DateOnly Date { get; set; }
    public decimal Total { get; set; }
    public decimal Received { get; set; }
    public decimal Deducted { get; set; }
    public decimal Credited { get; set; }
    /// <summary>Set when the owner issued it while lines were still waiting for the assessor.</summary>
    public string PendingOverride { get; set; } = "";
    /// <summary>For an insurer invoice: the claim it bills (the estimate that opened the claim).</summary>
    public long? ClaimEstimateId { get; set; }
    /// <summary>Free services given to the customer, shown at their normal price and taken off the total.</summary>
    public decimal Discount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public uint Version { get; set; }
    public List<InvoiceLine> Lines { get; set; } = [];
    public decimal Balance => Total - Received - Deducted - Credited;
}

public sealed class InvoiceLine
{
    public long Id { get; set; }
    public long InvoiceId { get; set; }
    public int SortOrder { get; set; }
    /// <summary>Main, S1, S2... the estimate the line came from.</summary>
    public string Estimate { get; set; } = "";
    public Section Section { get; set; }
    public string Description { get; set; } = "";
    public decimal Amount { get; set; }
    /// <summary>DR or TR when the line was allowed after a dismantle report or a test run. Printed apart on the invoice.</summary>
    public string Report { get; set; } = "";
}

public enum ReceiptMethod { Cash = 1, Cheque = 2, Bank = 3, Card = 4 }
public enum ChequeState { InHand = 1, Deposited = 2, Bounced = 3 }

/// <summary>Money received. Against an invoice, or an advance from a customer held until the customer bill.</summary>
public sealed class Receipt
{
    public long Id { get; set; }
    public string Number { get; set; } = "";
    public long JobId { get; set; }
    public long? InvoiceId { get; set; }
    public bool IsAdvance { get; set; }
    public long? AppliedToInvoiceId { get; set; }
    public DateOnly Date { get; set; }
    public decimal Amount { get; set; }
    public ReceiptMethod Method { get; set; }
    public string Reference { get; set; } = "";
    public string ChequeNo { get; set; } = "";
    public string ChequeBank { get; set; } = "";
    public DateOnly? ChequeDate { get; set; }
    public ChequeState? ChequeState { get; set; }
    public DateTimeOffset? ChequeStateAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public uint Version { get; set; }
}

/// <summary>Less paid by an insurer than invoiced, kept so it can be followed up.</summary>
public sealed class InsurerDeduction
{
    public long Id { get; set; }
    public long InvoiceId { get; set; }
    public long? ReceiptId { get; set; }
    public decimal Amount { get; set; }
    public string Reason { get; set; } = "";
    public DateOnly Date { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
}

public sealed class CreditNote
{
    public long Id { get; set; }
    public string Number { get; set; } = "";
    public long InvoiceId { get; set; }
    public DateOnly Date { get; set; }
    public decimal Amount { get; set; }
    public string Reason { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
}

public enum ExpenseKind { Expense = 1, Worker = 2, Salary = 3 }

/// <summary>What happens to a job expense on the customer's bill.</summary>
public enum JobCharge { ChargeCustomer = 1, FreeService = 2, CostOnly = 3 }

/// <summary>Money paid out other than shop bills: daily expenses, worker payments and salaries.</summary>
public sealed class Expense
{
    public long Id { get; set; }
    public ExpenseKind Kind { get; set; }
    public DateOnly Date { get; set; }
    public string Category { get; set; } = "";
    public string Description { get; set; } = "";
    public long? EmployeeId { get; set; }
    public decimal Amount { get; set; }
    /// <summary>Cash (1000) or Bank (1010).</summary>
    public int PaidFrom { get; set; }
    /// <summary>The job this was spent on. Its cost goes to that job.</summary>
    public long? JobId { get; set; }
    public JobCharge? Charge { get; set; }
    /// <summary>Price on the customer bill: what he pays, or for a free service the normal price that is then taken off.</summary>
    public decimal? BillPrice { get; set; }
    public long? InvoiceId { get; set; }
    /// <summary>Who received the money, such as the person paid a commission.</summary>
    public string PaidTo { get; set; } = "";
    /// <summary>Bill, receipt or cheque number.</summary>
    public string Reference { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
}

public enum SalvageStatus { InStock = 1, Sold = 2, Scrapped = 3 }

/// <summary>
/// An old part kept after a repair, such as a replaced bumper. It comes in at no cost, since the insurer paid for the new
/// part, so selling it is the garage's own income and never the job's. Some can be sold, some are scrapped.
/// </summary>
public sealed class SalvageItem
{
    public long Id { get; set; }
    public string Description { get; set; } = "";
    /// <summary>The job the part came off, and its estimate line when known.</summary>
    public long? JobId { get; set; }
    public long? LineId { get; set; }
    public string Note { get; set; } = "";
    public SalvageStatus Status { get; set; } = SalvageStatus.InStock;
    public decimal? SalePrice { get; set; }
    public string Buyer { get; set; } = "";
    public PayMethod? PaidBy { get; set; }
    public DateOnly? ClosedOn { get; set; }
    public string CloseNote { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public long? ClosedBy { get; set; }
    public uint Version { get; set; }
}

/// <summary>
/// The repaint costing sheet. The quantities of stores items used are the job's stock movements themselves: saving the
/// sheet moves stock to match it. Once the workshop manager or owner decides what the painters bear, it is closed.
/// </summary>
public sealed class RepaintSheet
{
    public long JobId { get; set; }
    public DateTimeOffset? SavedAt { get; set; }
    public long? SavedBy { get; set; }
    public string Note { get; set; } = "";
    public decimal? MaterialCost { get; set; }
    public decimal? Deduction { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public long? DecidedBy { get; set; }
    public uint Version { get; set; }
}

/// <summary>
/// Part of a repaint's cost a painter bears. It comes off what he is owed now; whatever is left comes off his next
/// earnings. Recovered says how much has come off so far.
/// </summary>
public sealed class WorkerDeduction
{
    public long Id { get; set; }
    public long EmployeeId { get; set; }
    public long RepaintJobId { get; set; }
    public decimal Amount { get; set; }
    public decimal Recovered { get; set; }
    public DateTimeOffset At { get; set; }
    public long By { get; set; }
    public DateTimeOffset? WrittenOffAt { get; set; }
}
