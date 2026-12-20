using System.Diagnostics;
using Ottavio.Claude;

namespace Ottavio.Desktop;

/// <summary>First sign-in: opens Claude Code's login, which in turn opens the browser.</summary>
static class ClaudeLogin
{
    public static int Run()
    {
        if (ClaudeCode.Locate() is not { } claude)
        {
            ErrorDialog.Show("Claude Code non trovato su questo PC.");
            return ExitCodes.Failed;
        }
        Process.Start(new ProcessStartInfo(claude, ["auth", "login"]) { UseShellExecute = true })?.Dispose();
        return ExitCodes.Ok;
    }
}
