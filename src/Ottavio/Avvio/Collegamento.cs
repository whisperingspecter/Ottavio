using System.Diagnostics;
using Ottavio.Claude;

namespace Ottavio.Avvio;

/// <summary>Primo accesso a Claude: apre il terminale di Claude Code, che a sua volta apre il browser.</summary>
static class Collegamento
{
    public static int Accedi()
    {
        if (ClaudeCode.Trova() is not { } claude)
        {
            Avviso.Mostra("Claude Code non trovato su questo PC.");
            return 1;
        }
        Process.Start(new ProcessStartInfo(claude, ["auth", "login"]) { UseShellExecute = true })?.Dispose();
        return 0;
    }
}
