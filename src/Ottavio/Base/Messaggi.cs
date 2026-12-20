namespace Ottavio.Base;

/// <summary>
/// Tutti i messaggi del registro in un posto solo. Il generatore di .NET li trasforma in codice
/// che non costruisce niente quando il registro è spento.
/// </summary>
static partial class Messaggi
{
    [LoggerMessage(LogLevel.Information, "Claude acceso, processo {Id}")]
    public static partial void ClaudeAcceso(this ILogger registro, int id);

    [LoggerMessage(LogLevel.Warning, "Claude non parte")]
    public static partial void ClaudeNonParte(this ILogger registro, Exception errore);

    [LoggerMessage(LogLevel.Warning, "Claude si è chiuso a metà risposta")]
    public static partial void ClaudeChiusoAMeta(this ILogger registro);

    [LoggerMessage(LogLevel.Warning, "stato di Claude non leggibile")]
    public static partial void StatoClaudeIlleggibile(this ILogger registro, Exception errore);

    [LoggerMessage(LogLevel.Warning, "voci.json non leggibile")]
    public static partial void ChiaviVoceIlleggibili(this ILogger registro);

    [LoggerMessage(LogLevel.Warning, "{Servizio} risponde {Codice}")]
    public static partial void ServizioVocaleRifiuta(this ILogger registro, string servizio, int codice);

    [LoggerMessage(LogLevel.Warning, "servizio vocale non raggiungibile: {Errore}")]
    public static partial void ServizioVocaleIrraggiungibile(this ILogger registro, string errore);
}
