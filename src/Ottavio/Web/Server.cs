using System.Net;
using Ottavio.Base;
using Ottavio.Claude;
using Ottavio.Note;
using Ottavio.Sistema;
using Ottavio.Voce;

namespace Ottavio.Web;

static class Server
{
    public const int GiaAcceso = 3;

    public static async Task<int> EseguiAsync(Percorsi percorsi, Impostazioni impostazioni)
    {
        await using var app = Crea(percorsi, impostazioni);
        try { await app.StartAsync(); }
        catch (IOException) { return GiaAcceso; }   // la porta è occupata
        await app.WaitForShutdownAsync();
        return 0;
    }

    /// <param name="modifica">I test ci sostituiscono Claude, l'orologio e l'apertura dei programmi.</param>
    public static WebApplication Crea(Percorsi percorsi, Impostazioni impostazioni, Action<IServiceCollection>? modifica = null)
    {
        var costruttore = WebApplication.CreateSlimBuilder(new WebApplicationOptions
        {
            ContentRootPath = AppContext.BaseDirectory,
            WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot"),
        });
        costruttore.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = 1_000_000;
            if (impostazioni.Porta == 0) k.Listen(IPAddress.Loopback, 0);
            else k.ListenLocalhost(impostazioni.Porta);
        });
        costruttore.Logging.ClearProviders().AddProvider(new RegistroSuFile(percorsi.Registro)).SetMinimumLevel(LogLevel.Information)
            .AddFilter("Microsoft", LogLevel.Warning).AddFilter("System", LogLevel.Warning);

        var servizi = costruttore.Services;
        servizi.AddSingleton(percorsi).AddSingleton(impostazioni).AddSingleton(TimeProvider.System);
        servizi.AddSingleton<CodiceAccesso>().AddSingleton<PrimoPiano>().AddSingleton<InfoSistema>();
        servizi.AddSingleton<CostruttoreMappa>().AddSingleton<Appunti>();
        servizi.AddSingleton(_ => new Apertura(impostazioni, Apertura.ConWindows));
        servizi.AddSingleton<IClaude, ClaudeCode>().AddSingleton<Agenti>().AddHostedService(s => s.GetRequiredService<Agenti>());
        servizi.AddSingleton(_ => new HttpClient { Timeout = TimeSpan.FromSeconds(15) });
        servizi.AddSingleton<ChiaviVoce>().AddSingleton<IVoce, VoceElevenLabs>().AddSingleton<IVoce, VoceAzure>().AddSingleton<Voci>();
        modifica?.Invoke(servizi);

        var app = costruttore.Build();
        app.Services.GetRequiredService<CodiceAccesso>();   // i file dei codici devono esistere prima della prima richiesta
        app.Services.GetRequiredService<InfoSistema>();    // l'uso del processore si misura tra due letture: la prima Ã¨ qui
        app.UsaProtezione();
        app.UseStaticFiles();
        app.MappaRotte();
        return app;
    }
}
