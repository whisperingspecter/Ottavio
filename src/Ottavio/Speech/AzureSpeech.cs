using System.Net;
using System.Text;

namespace Ottavio.Speech;

sealed class AzureSpeech(HttpClient http, SpeechKeys keys, ILogger<AzureSpeech> logger) : ITextToSpeech
{
    static readonly VoiceOption[] Voices =
    [
        new("azure:it-IT-Alessio:DragonHDLatestNeural", "Alessio HD, maschile", "Azure"),
        new("azure:it-IT-Isabella:DragonHDLatestNeural", "Isabella HD, femminile", "Azure"),
        new("azure:it-IT-GiuseppeMultilingualNeural", "Giuseppe multilingue, maschile", "Azure"),
        new("azure:it-IT-IsabellaMultilingualNeural", "Isabella multilingue, femminile", "Azure"),
        new("azure:it-IT-DiegoNeural", "Diego, maschile classica", "Azure"),
    ];

    public string Prefix => "azure:";

    public Task<IReadOnlyList<VoiceOption>> ListVoicesAsync(CancellationToken cancellation) =>
        Task.FromResult<IReadOnlyList<VoiceOption>>(keys.Azure is null ? [] : Voices);

    public async Task<byte[]?> SynthesizeAsync(string text, string voice, CancellationToken cancellation)
    {
        if (keys.Azure is not { } service) return null;
        if (!Voices.Any(v => v.Id == voice)) voice = Voices[0].Id;
        // some voices reject language switches: if so, try again without them
        foreach (var switchLanguages in new[] { true, false })
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"https://{service.Region}.tts.speech.microsoft.com/cognitiveservices/v1");
            request.Headers.Add("Ocp-Apim-Subscription-Key", service.Key);
            request.Headers.Add("X-Microsoft-OutputFormat", "audio-24khz-96kbitrate-mono-mp3");
            request.Headers.UserAgent.ParseAdd("Ottavio");
            request.Content = new StringContent(ForeignWords.ToSsml(text, voice[Prefix.Length..], switchLanguages), Encoding.UTF8, "application/ssml+xml");
            using var response = await http.SendAsync(request, cancellation);
            if (response.IsSuccessStatusCode) return await response.Content.ReadAsByteArrayAsync(cancellation);
            if (switchLanguages && response.StatusCode == HttpStatusCode.BadRequest) continue;
            logger.SpeechServiceRejected("Azure", (int)response.StatusCode);
            return null;
        }
        return null;
    }
}
