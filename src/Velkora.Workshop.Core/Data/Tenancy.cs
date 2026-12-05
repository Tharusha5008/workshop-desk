using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Npgsql;
using Velkora.Workshop.Core.Domain;
using Velkora.Workshop.Core.Rules;
using Velkora.Workshop.Core.Services;

namespace Velkora.Workshop.Core.Data;

public sealed class TenantOptions
{
    /// <summary>Server connection without a database name, for example Host=db;Username=velkora;Password=...</summary>
    public string Server { get; set; } = "";
    public string ControlDatabase { get; set; } = "velkora_control";

    /// <summary>
    /// Connections each garage may hold at once. Several garages share one Postgres server, whose limit (max_connections,
    /// 100 by default) must stay above the garages times this number, plus a few for backups and admin. When all are busy a
    /// request waits for one to come free instead of failing. Set "Maximum Pool Size" in Server to change it.
    /// </summary>
    public const int DefaultPoolSize = 20;

    public string For(string database)
    {
        var b = new NpgsqlConnectionStringBuilder(Server) { Database = database };
        if (!Server.Contains("Maximum Pool Size", StringComparison.OrdinalIgnoreCase) && !Server.Contains("MaxPoolSize", StringComparison.OrdinalIgnoreCase))
            b.MaxPoolSize = DefaultPoolSize;
        return b.ConnectionString;
    }
}

/// <summary>Finds the garage for a request from its host name. Cached for a minute.</summary>
public sealed class TenantDirectory(TenantOptions options)
{
    private ConcurrentDictionary<string, Tenant> _byHost = new(StringComparer.OrdinalIgnoreCase);
    private DateTimeOffset _loadedAt = DateTimeOffset.MinValue;
    private readonly SemaphoreSlim _lock = new(1, 1);

    public async Task<Tenant?> FindAsync(string host, CancellationToken ct = default)
    {
        if (DateTimeOffset.UtcNow - _loadedAt > TimeSpan.FromMinutes(1)) await ReloadAsync(ct);
        return _byHost.TryGetValue(host, out var t) && t.IsActive ? t : null;
    }

    public async Task ReloadAsync(CancellationToken ct = default)
    {
        await _lock.WaitAsync(ct);
        try
        {
            await using var db = ControlDbFactory.Create(options);
            var tenants = await db.Tenants.AsNoTracking().ToListAsync(ct);
            var map = new ConcurrentDictionary<string, Tenant>(StringComparer.OrdinalIgnoreCase);
            foreach (var t in tenants) foreach (var h in t.Hosts) map[h] = t;
            _byHost = map;
            _loadedAt = DateTimeOffset.UtcNow;
        }
        finally { _lock.Release(); }
    }
}

public static class ControlDbFactory
{
    public static ControlDb Create(TenantOptions o) =>
        new(new DbContextOptionsBuilder<ControlDb>().UseNpgsql(o.For(o.ControlDatabase)).Options);
}

public static class WorkshopDbFactory
{
    public static DbContextOptions<WorkshopDb> Options(string connectionString) =>
        new DbContextOptionsBuilder<WorkshopDb>().UseNpgsql(connectionString).Options;
}

public sealed record NewTenant(string Slug, string Name, IReadOnlyList<string> Hosts, string OwnerUsername, string OwnerName, string OwnerPassword);

/// <summary>Creates and upgrades garage databases.</summary>
public sealed class TenantProvisioner(TenantOptions options, IClock clock)
{
    private static readonly Regex SlugRx = new("^[a-z][a-z0-9]{1,30}$");

    public async Task EnsureControlAsync(CancellationToken ct = default)
    {
        await CreateDatabaseIfMissingAsync(options.ControlDatabase, ct);
        await using var db = ControlDbFactory.Create(options);
        await db.Database.MigrateAsync(ct);
    }

    public sealed record TenantSummary(string Slug, string Name, IReadOnlyList<string> Hosts, bool IsActive, string Owner);

    /// <summary>Every garage with its addresses and the owner's login, for the tenant-list command.</summary>
    public async Task<IReadOnlyList<TenantSummary>> ListAsync(CancellationToken ct = default)
    {
        await using var control = ControlDbFactory.Create(options);
        var list = new List<TenantSummary>();
        foreach (var t in await control.Tenants.AsNoTracking().OrderBy(t => t.Slug).ToListAsync(ct))
        {
            string owner;
            try
            {
                await using var db = new WorkshopDb(WorkshopDbFactory.Options(options.For(t.DatabaseName)));
                owner = await db.Users.AsNoTracking().Where(u => u.Role == Role.Owner).OrderBy(u => u.Id)
                    .Select(u => u.Username + " (" + u.DisplayName + ")").FirstOrDefaultAsync(ct) ?? "none";
            }
            catch (Npgsql.PostgresException) { owner = "database not reachable"; }
            list.Add(new TenantSummary(t.Slug, t.Name, t.Hosts, t.IsActive, owner));
        }
        return list;
    }

    public async Task<Tenant> CreateAsync(NewTenant n, CancellationToken ct = default)
    {
        if (!SlugRx.IsMatch(n.Slug)) throw new BusinessRuleException("slug", "Slug must be 2 to 31 lower case letters or digits, starting with a letter.");
        if (n.Hosts.Count == 0) throw new BusinessRuleException("hosts", "Give at least one host name.");
        await EnsureControlAsync(ct);
        await using var control = ControlDbFactory.Create(options);
        if (await control.Tenants.AnyAsync(t => t.Slug == n.Slug, ct)) throw new BusinessRuleException("slug", "A garage with this slug already exists.");

        var dbName = $"vw_{n.Slug}";
        await CreateDatabaseIfMissingAsync(dbName, ct);
        await using (var db = new WorkshopDb(WorkshopDbFactory.Options(options.For(dbName))))
        {
            await db.Database.MigrateAsync(ct);
            var masters = new MasterService(db, clock);
            await masters.SaveProfileAsync(null, new ProfileInput(n.Name, "", "", "", "", 50m), ct);
            await masters.CreateUserAsync(null, new CreateUserRequest(n.OwnerUsername, n.OwnerName, Role.Owner, n.OwnerPassword), ct);
        }
        var tenant = new Tenant
        {
            Slug = n.Slug, Name = Text.Required(n.Name, "name", "Garage name", 120),
            Hosts = n.Hosts.Select(h => h.Trim().ToLowerInvariant()).ToList(), DatabaseName = dbName, CreatedAt = clock.Now,
        };
        control.Tenants.Add(tenant);
        await control.SaveChangesAsync(ct);
        return tenant;
    }

    /// <summary>Applies pending migrations to every garage database. Run at start up before taking requests.</summary>
    public async Task MigrateAllAsync(CancellationToken ct = default)
    {
        await EnsureControlAsync(ct);
        await using var control = ControlDbFactory.Create(options);
        foreach (var t in await control.Tenants.AsNoTracking().ToListAsync(ct))
        {
            await using var db = new WorkshopDb(WorkshopDbFactory.Options(options.For(t.DatabaseName)));
            await db.Database.MigrateAsync(ct);
        }
    }

    private async Task CreateDatabaseIfMissingAsync(string name, CancellationToken ct)
    {
        if (!Regex.IsMatch(name, "^[a-z_][a-z0-9_]{1,62}$")) throw new ArgumentException("Bad database name.");
        await using var conn = new NpgsqlConnection(options.For("postgres"));
        await conn.OpenAsync(ct);
        await using var check = new NpgsqlCommand("SELECT 1 FROM pg_database WHERE datname = @n", conn);
        check.Parameters.AddWithValue("n", name);
        if (await check.ExecuteScalarAsync(ct) is not null) return;
        // The name is checked against a strict pattern above; CREATE DATABASE can't take a parameter.
        await using var create = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", conn);
        await create.ExecuteNonQueryAsync(ct);
    }
}

// Used by "dotnet ef migrations add" only.
public sealed class WorkshopDbDesignFactory : IDesignTimeDbContextFactory<WorkshopDb>
{
    public WorkshopDb CreateDbContext(string[] args) =>
        new(WorkshopDbFactory.Options(Environment.GetEnvironmentVariable("VW_DESIGN_DB") ?? "Host=localhost;Database=vw_design;Username=postgres"));
}

public sealed class ControlDbDesignFactory : IDesignTimeDbContextFactory<ControlDb>
{
    public ControlDb CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ControlDb>().UseNpgsql(Environment.GetEnvironmentVariable("VW_DESIGN_DB") ?? "Host=localhost;Database=velkora_control;Username=postgres").Options);
}
