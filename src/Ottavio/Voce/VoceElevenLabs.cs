using System.Net;

namespace Ottavio.Voce;

sealed class VoceElevenLabs(HttpClient http, ChiaviVoce chiavi, TimeProvider orologio, ILogger<VoceElevenLabs> registro) : IVoce
{
    const string Indirizzo = "https://api.elevenlabs.io/v1/";
    static readonly TimeSpan Pausa = TimeSpan.FromMinutes(30);
    DateTimeOffset inPausaFino;

    sealed record Elenco(List<Dettagli> Voices);
    sealed record Dettagli(string Voice_id, string Name, Dictionary<string, string?>? Labels);

    public string Prefisso => "el:";

    public async Task<IReadOnlyList<VoceDisponibile>> VociAsync(CancellationToken fine)
    {
        if (chiavi.ElevenLabs is not { } servizio) return [];
        using var richiesta = Richiesta(HttpMethod.Get, "voices", servizio);
        using var risposta = await http.SendAsync(richiesta, fine);
        if (!risposta.IsSuccessStatusCode) { registro.ServizioVocaleRifiuta("ElevenLabs", (int)risposta.StatusCode); return []; }
        var elenco = await risposta.Content.ReadFromJsonAsync<Elenco>(fine);
        return [.. (elenco?.Voices ?? []).OrderByDescending(Preferenza).ThenBy(v => v.Name)
            .Select(v => new VoceDisponibile(Prefisso + v.Voice_id, v.Name, "ElevenLabs"))];
    }

    /// <summary>Prima le italiane, poi le britanniche: a un maggiordomo si addicono.</summary>
    static int Preferenza(Dettagli v)
    {
        string Voce(string nome) => v.Labels?.GetValueOrDefault(nome)?.ToLowerInvariant() ?? "";
        var accento = Voce("accent");
        return (Voce("language").StartsWith("it", StringComparison.Ordinal) || accento.Contains("ital") ? 4 : 0) + (accento.Contains("brit") ? 2 : 0) + (Voce("gender") == "male" ? 1 : 0);
    }

    public async Task<byte[]?> LeggiAsync(string testo, string voce, CancellationToken fine)
    {
        var id = voce[Prefisso.Length..];
        if (chiavi.ElevenLabs is not { } servizio || orologio.GetUtcNow() < inPausaFino || id.Length == 0 || !id.All(char.IsAsciiLetterOrDigit)) return null;
        using var richiesta = Richiesta(HttpMethod.Post, $"text-to-speech/{id}?output_format=mp3_44100_128", servizio);
        richiesta.Content = JsonContent.Create(new { text = ParoleStraniere.Togli(testo), model_id = servizio.Modello ?? "eleven_v4_turbo" });
        using var risposta = await http.SendAsync(richiesta, fine);
        if (risposta.IsSuccessStatusCode) return await risposta.Content.ReadAsByteArrayAsync(fine);
        // caratteri finiti o chiave rifiutata: inutile insistere a ogni frase
        if (risposta.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.PaymentRequired or HttpStatusCode.TooManyRequests)
            inPausaFino = orologio.GetUtcNow() + Pausa;
        registro.ServizioVocaleRifiuta("ElevenLabs", (int)risposta.StatusCode);
        return null;
    }

    static HttpRequestMessage Richiesta(HttpMethod metodo, string percorso, ChiaviVoce.Servizio servizio)
    {
        var richiesta = new HttpRequestMessage(metodo, Indirizzo + percorso);
        richiesta.Headers.Add("xi-api-key", servizio.Chiave);
        return richiesta;
    }
}
