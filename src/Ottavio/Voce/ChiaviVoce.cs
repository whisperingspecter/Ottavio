using System.Text.Json;
using Ottavio.Base;

namespace Ottavio.Voce;

/// <summary>
/// Le chiavi dei servizi vocali, lette da voci.json nella cartella dei dati:
/// { "elevenLabs": { "chiave": "…" }, "azure": { "chiave": "…", "regione": "westeurope" } }
/// </summary>
sealed class ChiaviVoce(Percorsi percorsi, ILogger<ChiaviVoce> registro)
{
    public sealed record Servizio(string? Chiave, string? Regione = null, string? Modello = null);
    sealed record Contenuto(Servizio? ElevenLabs, Servizio? Azure);

    public Servizio? ElevenLabs => Valido(Leggi()?.ElevenLabs);
    public Servizio? Azure => Valido(Leggi()?.Azure) is { Regione: { Length: > 0 } r } s && r.All(char.IsAsciiLetterOrDigit) ? s : null;

    static Servizio? Valido(Servizio? s) => string.IsNullOrWhiteSpace(s?.Chiave) ? null : s;

    Contenuto? Leggi()
    {
        if (!File.Exists(percorsi.ChiaviVoce)) return null;
        try { return JsonSerializer.Deserialize<Contenuto>(File.ReadAllText(percorsi.ChiaviVoce), JsonSerializerOptions.Web); }
        catch (Exception e) when (e is JsonException or IOException) { registro.LogWarning("voci.json non leggibile"); return null; }
    }
}
