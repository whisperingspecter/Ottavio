using System.Diagnostics;

namespace Ottavio.Desktop;

/// <summary>Opens an Ottavio page as an Edge app window, starting the server first if needed.</summary>
static class AppWindow
{
    static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(250);
    const int MaxPolls = 60;

    public static async Task<int> OpenAsync(Workspace workspace, AppPaths paths, Settings settings)
    {
        if (!await EnsureServerAsync(settings))
        {
            ErrorDialog.Show($"Ottavio non si avvia. La porta {settings.Port} potrebbe essere occupata.\nDettagli: {paths.Log}");
            return ExitCodes.Failed;
        }
        Process.Start(new ProcessStartInfo("msedge")
        {
            UseShellExecute = true,
            Arguments = $"--app=http://localhost:{settings.Port}/{workspace.Slug()}?app --user-data-dir=\"{paths.EdgeProfile}\" " +
                "--autoplay-policy=no-user-gesture-required --window-size=1440,900 --no-first-run --no-default-browser-check",
        })?.Dispose();
        return ExitCodes.Ok;
    }

    /// <summary>True once a server answers on the configured port; starts one in the background if none does.</summary>
    public static async Task<bool> EnsureServerAsync(Settings settings)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
        if (await IsUpAsync()) return true;
        Process.Start(new ProcessStartInfo(Environment.ProcessPath!, ["serve"]) { UseShellExecute = false, CreateNoWindow = true })?.Dispose();
        for (var i = 0; i < MaxPolls; i++)
        {
            await Task.Delay(PollInterval);
            if (await IsUpAsync()) return true;
        }
        return false;

        async Task<bool> IsUpAsync()
        {
            try { return await http.GetStringAsync($"http://localhost:{settings.Port}/ping") == "ottavio"; }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return false; }
        }
    }
}
