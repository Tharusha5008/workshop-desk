using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Velkora.Workshop.Core.Data;
using Velkora.Workshop.Core.Domain;
using Velkora.Workshop.Core.Rules;

namespace Velkora.Workshop.Core.Services;

public sealed record SignInResult(bool Ok, string? Token, string? Error, User? User);

/// <summary>
/// Passwords use ASP.NET Core's PasswordHasher (PBKDF2, HMAC-SHA512, 100,000 iterations, constant time compare).
/// Sessions live in the garage database so they can be ended at any time.
/// </summary>
public sealed class AuthService(WorkshopDb db, IClock clock)
{
    public static readonly TimeSpan IdleTimeout = TimeSpan.FromHours(12);
    public static readonly TimeSpan MaxSession = TimeSpan.FromDays(7);
    private const int FreeAttempts = 5;
    private static readonly PasswordHasher<User> Hasher = new();
    // Used when the username does not exist, so a wrong username takes as long as a wrong password.
    private static readonly string DummyHash = Hasher.HashPassword(new User(), Guid.NewGuid().ToString());

    public static string HashPassword(string password)
    {
        ValidatePassword(password);
        return Hasher.HashPassword(new User(), password);
    }

    public static void ValidatePassword(string password)
    {
        if (password.Length < 8) throw new BusinessRuleException("password", "Password must be at least 8 characters.");
        if (password.Length > 128) throw new BusinessRuleException("password", "Password is too long.");
    }

    public async Task<SignInResult> SignInAsync(string? username, string? password, string ip, string userAgent, CancellationToken ct = default)
    {
        var name = Text.Clean(username).ToLowerInvariant();
        var pass = password ?? "";
        var user = name.Length == 0 ? null : await db.Users.FirstOrDefaultAsync(u => u.Username == name, ct);
        const string generic = "Username or password is not correct.";

        if (user is null)
        {
            Hasher.VerifyHashedPassword(new User(), DummyHash, pass);
            return new(false, null, generic, null);
        }
        if (!user.IsActive) return new(false, null, "This login is switched off. Ask the owner.", null);
        if (user.LockedUntil is { } until && until > clock.Now)
            return new(false, null, $"Too many wrong attempts. Try again after {until.ToOffset(TimeSpan.FromHours(5.5)):h:mm tt}.", null);

        var check = Hasher.VerifyHashedPassword(user, user.PasswordHash, pass);
        if (check == PasswordVerificationResult.Failed)
        {
            user.FailedSignIns++;
            if (user.FailedSignIns >= FreeAttempts)
            {
                // 1, 2, 4, 8 ... minutes, at most one hour.
                var minutes = Math.Min(60, Math.Pow(2, user.FailedSignIns - FreeAttempts));
                user.LockedUntil = clock.Now.AddMinutes(minutes);
            }
            Audit.Add(db, clock, null, "sign_in_failed", "user", user.Id);
            await db.SaveChangesAsync(ct);
            return new(false, null, generic, null);
        }
        if (check == PasswordVerificationResult.SuccessRehashNeeded) user.PasswordHash = Hasher.HashPassword(user, pass);
        if (user.Role == Role.Technician && (await db.Profile.AsNoTracking().FirstOrDefaultAsync(ct))?.TechnicianLogins == false)
            return new(false, null, "Technicians don't sign in at this garage. The workshop manager keeps the work order.", null);

        user.FailedSignIns = 0;
        user.LockedUntil = null;
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        db.Sessions.Add(new Session
        {
            TokenHash = HashToken(token),
            UserId = user.Id,
            CreatedAt = clock.Now,
            LastSeenAt = clock.Now,
            ExpiresAt = clock.Now.Add(MaxSession),
            IpAddress = Text.Clean(ip),
            UserAgent = Text.Clean(userAgent).Length > 300 ? Text.Clean(userAgent)[..300] : Text.Clean(userAgent),
        });
        Audit.Add(db, clock, new Actor(user.Id, user.Role, user.DisplayName), "sign_in", "user", user.Id);
        await db.SaveChangesAsync(ct);
        return new(true, token, null, user);
    }

    /// <summary>Returns the user for a session token, or null if the session is missing, ended or idle too long.</summary>
    public async Task<User?> ValidateAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 100) return null;
        var hash = HashToken(token);
        var s = await db.Sessions.Include(x => x.User).FirstOrDefaultAsync(x => x.TokenHash == hash, ct);
        var now = clock.Now;
        if (s?.User is null || s.RevokedAt is not null || s.ExpiresAt <= now || s.LastSeenAt.Add(IdleTimeout) <= now || !s.User.IsActive)
            return null;
        if (now - s.LastSeenAt > TimeSpan.FromMinutes(5))
        {
            s.LastSeenAt = now;
            await db.SaveChangesAsync(ct);
        }
        return s.User;
    }

    public async Task SignOutAsync(string? token, CancellationToken ct = default)
    {
        if (string.IsNullOrEmpty(token)) return;
        var hash = HashToken(token);
        var s = await db.Sessions.FirstOrDefaultAsync(x => x.TokenHash == hash, ct);
        if (s is null || s.RevokedAt is not null) return;
        s.RevokedAt = clock.Now;
        await db.SaveChangesAsync(ct);
    }

    public static byte[] HashToken(string token) => SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token));
}
