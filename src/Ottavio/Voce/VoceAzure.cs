using System.Net;
using System.Text;

namespace Ottavio.Voce;

sealed class VoceAzure(HttpClient http, ChiaviVoce chiavi, ILogger<VoceAzure> registro) : IVoce
{
    static readonly VoceDisponibile[] Scelte =
    [
        new("azure:it-IT-Alessio:DragonHDLatestNeural", "Alessio HD, maschile", "Azure"),
        new("azure:it-IT-Isabella:DragonHDLatestNeural", "Isabella HD, femminile", "Azure"),
        new("azure:it-IT-GiuseppeMultilingualNeural", "Giuseppe multilingue, maschile", "Azure"),
        new("azure:it-IT-IsabellaMultilingualNeural", "Isabella multilingue, femminile", "Azure"),
        new("azure:it-IT-DiegoNeural", "Diego, maschile classica", "Azure"),
    ];

    public string Prefisso => "azure:";

    public Task<IReadOnlyList<VoceDisponibile>> VociAsync(CancellationToken fine) =>
        Task.FromResult<IReadOnlyList<VoceDisponibile>>(chiavi.Azure is null ? [] : Scelte);

    public async Task<byte[]?> LeggiAsync(string testo, string voce, CancellationToken fine)
    {
        if (chiavi.Azure is not { } servizio) return null;
        if (!Scelte.Any(v => v.Nome == voce)) voce = Scelte[0].Nome;
        // alcune voci rifiutano il cambio di lingua: in quel caso riprovo senza
        foreach (var conLingue in new[] { true, false })
        {
            using var richiesta = new HttpRequestMessage(HttpMethod.Post, $"https://{servizio.Regione}.tts.speech.microsoft.com/cognitiveservices/v1");
            richiesta.Headers.Add("Ocp-Apim-Subscription-Key", servizio.Chiave);
            richiesta.Headers.Add("X-Microsoft-OutputFormat", "audio-24khz-96kbitrate-mono-mp3");
            richiesta.Headers.UserAgent.ParseAdd("Ottavio");
            richiesta.Content = new StringContent(ParoleStraniere.InSsml(testo, voce[Prefisso.Length..], conLingue), Encoding.UTF8, "application/ssml+xml");
            using var risposta = await http.SendAsync(richiesta, fine);
            if (risposta.IsSuccessStatusCode) return await risposta.Content.ReadAsByteArrayAsync(fine);
            if (conLingue && risposta.StatusCode == HttpStatusCode.BadRequest) continue;
            registro.LogWarning("Azure risponde {Codice}", (int)risposta.StatusCode);
            return null;
        }
        return null;
    }
}
