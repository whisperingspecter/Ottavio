using System.Net;
using Ottavio.Claude;
using Ottavio.Machine;
using Ottavio.Notes;
using Ottavio.Speech;

namespace Ottavio.Web;

static class WebServer
{
    const long MaxRequestBytes = 1_000_000;

    public static async Task<int> RunAsync(AppPaths paths, Settings settings)
    {
        await using var app = Create(paths, settings);
        try { await app.StartAsync(); }
        catch (IOException) { return ExitCodes.PortInUse; }
        await app.WaitForShutdownAsync();
        return ExitCodes.Ok;
    }

    /// <param name="configure">Lets tests replace Claude, the clock and the program launcher.</param>
    public static WebApplication Create(AppPaths paths, Settings settings, Action<IServiceCollection>? configure = null)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions
        {
            ContentRootPath = AppContext.BaseDirectory,
            WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot"),
        });
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            kestrel.AddServerHeader = false;
            kestrel.Limits.MaxRequestBodySize = MaxRequestBytes;
            if (settings.Port == 0) kestrel.Listen(IPAddress.Loopback, 0);
            else kestrel.ListenLocalhost(settings.Port);
        });
        builder.Logging.ClearProviders().AddProvider(new FileLoggerProvider(paths.Log)).SetMinimumLevel(LogLevel.Information)
            .AddFilter("Microsoft", LogLevel.Warning).AddFilter("System", LogLevel.Warning);

        var services = builder.Services;
        services.AddSingleton(paths).AddSingleton(settings).AddSingleton(TimeProvider.System);
        services.AddSingleton<AccessTokens>().AddSingleton<FocusTracker>().AddSingleton<SystemMonitor>();
        services.AddSingleton<MapBuilder>().AddSingleton<Inbox>();
        services.AddSingleton(_ => new Launcher(settings, Launcher.OpenWithShell));
        services.AddSingleton<IClaude, ClaudeCode>().AddSingleton<Agents>().AddHostedService(s => s.GetRequiredService<Agents>());
        services.AddSingleton(_ => new HttpClient { Timeout = TimeSpan.FromSeconds(15) });
        services.AddSingleton<SpeechKeys>().AddSingleton<ITextToSpeech, ElevenLabsSpeech>().AddSingleton<ITextToSpeech, AzureSpeech>().AddSingleton<SpeechRouter>();
        configure?.Invoke(services);

        var app = builder.Build();
        app.Services.GetRequiredService<AccessTokens>();    // the token files must exist before the first request
        app.Services.GetRequiredService<SystemMonitor>();   // takes the first CPU reading
        app.UseRequestGuard();
        app.UseStaticFiles();
        app.MapOttavioEndpoints();
        return app;
    }
}
