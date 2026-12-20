using System.Diagnostics;
using Ottavio.Base;

namespace Ottavio.Avvio;

/// <summary>Apre una pagina di Ottavio come finestra di Edge, accendendo prima il server se serve.</summary>
static class Finestra
{
    public static async Task<int> ApriAsync(Ambito ambito, Percorsi percorsi, Impostazioni impostazioni)
    {
        if (!await AccendiAsync(impostazioni))
        {
            Avviso.Mostra($"Ottavio non si avvia. La porta {impostazioni.Porta} potrebbe essere occupata.\nDettagli: {percorsi.Registro}");
            return 1;
        }
        Process.Start(new ProcessStartInfo("msedge")
        {
            UseShellExecute = true,
            Arguments = $"--app=http://localhost:{impostazioni.Porta}/{ambito.Nome()}?app --user-data-dir=\"{percorsi.ProfiloEdge}\" " +
                "--autoplay-policy=no-user-gesture-required --window-size=1440,900 --no-first-run --no-default-browser-check",
        })?.Dispose();
        return 0;
    }

    public static async Task<bool> AccendiAsync(Impostazioni impostazioni)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
        if (await RispondeAsync()) return true;
        Process.Start(new ProcessStartInfo(Environment.ProcessPath!, ["servi"]) { UseShellExecute = false, CreateNoWindow = true })?.Dispose();
        for (var i = 0; i < 60; i++)
        {
            await Task.Delay(250);
            if (await RispondeAsync()) return true;
        }
        return false;

        async Task<bool> RispondeAsync()
        {
            try { return await http.GetStringAsync($"http://localhost:{impostazioni.Porta}/ping") == "ottavio"; }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return false; }
        }
    }
}
