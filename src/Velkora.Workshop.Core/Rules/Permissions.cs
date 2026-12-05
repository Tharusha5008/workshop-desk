using Velkora.Workshop.Core.Domain;

namespace Velkora.Workshop.Core.Rules;

public enum Permission
{
    JobsView,
    JobsCreate,
    JobsEdit,
    EstimatesEdit,
    RevisionsEdit,
    WorkBeforeApproval,
    WorkOrdersEdit,
    InsurersManage,
    ProfitView,
    UsersManage,
    SettingsManage,
    AuditView,
    EmployeesManage,
    JobAmountsSet,
    DocumentsDelete,
    LiveBoardView,
    PurchasingEdit,
    SuppliersManage,
    SupplierPay,
    PurchaseAboveApproved,
    BillsCancel,
    StoresEdit,
    PaintEdit,
    InvoicesCreate,
    ReceiptsRecord,
    CreditNotes,
    ExpensesRecord,
    MoneyView,
    /// <summary>Owner's own money into or out of the business, and opening balances.</summary>
    OwnerMoney,
    /// <summary>Type in a job's paper costing sheet.</summary>
    CostSheetEnter,
    /// <summary>Check the typed sheet against the paper and lock it. Locking moves stock and writes worker pay.</summary>
    CostSheetLock,
    /// <summary>Change the printed rows of the costing sheet.</summary>
    CostSheetRows,
}

/// <summary>Who can do what. Checked by the API on every request, never only in the browser.</summary>
public static class Permissions
{
    private static readonly Dictionary<Role, HashSet<Permission>> Map = new()
    {
        [Role.Owner] = [.. Enum.GetValues<Permission>()],
        // The system administrator: every right, to check and correct the work flow. Money is still corrected by reversing.
        [Role.Admin] = [.. Enum.GetValues<Permission>()],
        [Role.WorkshopManager] = [Permission.JobsView, Permission.JobsCreate, Permission.JobsEdit,
            Permission.WorkBeforeApproval, Permission.WorkOrdersEdit, Permission.EmployeesManage, Permission.JobAmountsSet, Permission.LiveBoardView,
            Permission.CostSheetEnter, Permission.CostSheetLock],
        // Inspects the car, decides what is to be done and follows the job through the workshop. No money.
        [Role.ServiceAdvisor] = [Permission.JobsView, Permission.JobsCreate, Permission.JobsEdit, Permission.EstimatesEdit, Permission.LiveBoardView],
        [Role.FrontDesk] = [Permission.JobsView, Permission.JobsCreate, Permission.JobsEdit,
            Permission.EstimatesEdit, Permission.RevisionsEdit, Permission.InsurersManage, Permission.ReceiptsRecord],
        [Role.Purchasing] = [Permission.JobsView, Permission.PurchasingEdit, Permission.SuppliersManage],
        [Role.StoreKeeper] = [Permission.JobsView, Permission.StoresEdit, Permission.PaintEdit, Permission.CostSheetEnter, Permission.CostSheetLock, Permission.CostSheetRows],
        // The accountant types the costing sheet from the workshop manager's paper; someone else checks and locks it.
        [Role.Accounts] = [Permission.JobsView, Permission.CostSheetEnter, Permission.SuppliersManage, Permission.SupplierPay, Permission.InvoicesCreate,
            Permission.ReceiptsRecord, Permission.ExpensesRecord, Permission.MoneyView],
        [Role.Technician] = [Permission.JobsView],
    };

    public static bool Has(Role role, Permission permission) =>
        Map.TryGetValue(role, out var set) && set.Contains(permission);

    public static IReadOnlyList<string> For(Role role) =>
        Map.TryGetValue(role, out var set) ? set.Select(p => p.ToString()).OrderBy(p => p).ToList() : [];

    public static void Require(Role role, Permission permission)
    {
        if (!Has(role, permission)) throw new ForbiddenException("You don't have permission to do this.");
    }

    public static void RequireAny(Role role, params Permission[] permissions)
    {
        if (!permissions.Any(p => Has(role, p))) throw new ForbiddenException("You don't have permission to do this.");
    }

    /// <summary>Invoices, receipts and amounts owed. Technicians, stores and purchasing do not see them.</summary>
    public static readonly Permission[] InvoiceReaders = [Permission.InvoicesCreate, Permission.ReceiptsRecord, Permission.MoneyView];
}
