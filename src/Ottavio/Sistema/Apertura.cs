using System.Diagnostics;
using Ottavio.Base;

namespace Ottavio.Sistema;

/// <summary>Cosa può aprire la pagina delle note: siti, programmi dell'elenco e cartelle del vault. Nient'altro.</summary>
sealed class Apertura(Impostazioni impostazioni, Action<string> apri)
{
    public sealed record Richiesta(string? Url = null, string? App = null, string? Cartella = null);

    public static void ConWindows(string cosa) => Process.Start(new ProcessStartInfo(cosa) { UseShellExecute = true })?.Dispose();

    /// <returns>false se la richiesta non è consentita.</returns>
    public bool Prova(Richiesta richiesta)
    {
        if (Consentito(richiesta) is not { } cosa) return false;
        apri(cosa);
        return true;
    }

    string? Consentito(Richiesta richiesta) => richiesta switch
    {
        { Url: { } url } => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "http" or "https" ? u.AbsoluteUri : null,
        { App: { } app } => impostazioni.Programmi.GetValueOrDefault(app.ToLowerInvariant()),
        { Cartella: { } cartella } => NelVault(cartella),
        _ => null,
    };

    string? NelVault(string relativa)
    {
        var vault = impostazioni.CartellaNote();
        var piena = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.Combine(vault, relativa)));
        var dentro = piena.Equals(vault, StringComparison.OrdinalIgnoreCase) || piena.StartsWith(vault + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        return dentro && Directory.Exists(piena) ? piena : null;
    }
}
