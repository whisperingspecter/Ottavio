using System.Diagnostics;

namespace Ottavio.Machine;

/// <summary>What the notes page may open: web sites, listed programs and vault folders. Nothing else.</summary>
sealed class Launcher(Settings settings, Action<string> open)
{
    public sealed record Request(string? Url = null, string? App = null, string? Folder = null);

    public static void OpenWithShell(string target) => Process.Start(new ProcessStartInfo(target) { UseShellExecute = true })?.Dispose();

    /// <returns>false when the request is not allowed.</returns>
    public bool TryOpen(Request request)
    {
        if (Resolve(request) is not { } target) return false;
        open(target);
        return true;
    }

    string? Resolve(Request request) => request switch
    {
        { Url: { } url } => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? uri.AbsoluteUri : null,
        { App: { } app } => settings.Programs.GetValueOrDefault(app.ToLowerInvariant()),
        { Folder: { } folder } => InsideVault(folder),
        _ => null,
    };

    string? InsideVault(string relative)
    {
        var vault = settings.ResolveNotesFolder();
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.Combine(vault, relative)));
        var inside = full.Equals(vault, StringComparison.OrdinalIgnoreCase) || full.StartsWith(vault + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        return inside && Directory.Exists(full) ? full : null;
    }
}
