using System.Net;
using System.Text.Json.Serialization;

namespace Ottavio.Speech;

sealed class ElevenLabsSpeech(HttpClient http, SpeechKeys keys, TimeProvider clock, ILogger<ElevenLabsSpeech> logger) : ITextToSpeech
{
    const string BaseUrl = "https://api.elevenlabs.io/v1/";
    const string DefaultModel = "eleven_v4_turbo";
    static readonly TimeSpan Backoff = TimeSpan.FromMinutes(30);
    DateTimeOffset pausedUntil;

    sealed record VoiceList(List<VoiceDetails> Voices);
    sealed record VoiceDetails([property: JsonPropertyName("voice_id")] string VoiceId, string Name, Dictionary<string, string?>? Labels);

    public string Prefix => "el:";

    public async Task<IReadOnlyList<VoiceOption>> ListVoicesAsync(CancellationToken cancellation)
    {
        if (keys.ElevenLabs is not { } service) return [];
        using var request = CreateRequest(HttpMethod.Get, "voices", service);
        using var response = await http.SendAsync(request, cancellation);
        if (!response.IsSuccessStatusCode) { logger.SpeechServiceRejected("ElevenLabs", (int)response.StatusCode); return []; }
        var list = await response.Content.ReadFromJsonAsync<VoiceList>(cancellation);
        return [.. (list?.Voices ?? []).OrderByDescending(Preference).ThenBy(v => v.Name)
            .Select(v => new VoiceOption(Prefix + v.VoiceId, v.Name, "ElevenLabs"))];
    }

    /// <summary>Italian voices first, then British ones: they suit a butler.</summary>
    static int Preference(VoiceDetails voice)
    {
        string Label(string name) => voice.Labels?.GetValueOrDefault(name)?.ToLowerInvariant() ?? "";
        var accent = Label("accent");
        var italian = Label("language").StartsWith("it", StringComparison.Ordinal) || accent.Contains("ital", StringComparison.Ordinal);
        return (italian ? 4 : 0) + (accent.Contains("brit", StringComparison.Ordinal) ? 2 : 0) + (Label("gender") == "male" ? 1 : 0);
    }

    public async Task<byte[]?> SynthesizeAsync(string text, string voice, CancellationToken cancellation)
    {
        var id = voice[Prefix.Length..];
        if (keys.ElevenLabs is not { } service || clock.GetUtcNow() < pausedUntil || id.Length == 0 || !id.All(char.IsAsciiLetterOrDigit)) return null;
        using var request = CreateRequest(HttpMethod.Post, $"text-to-speech/{id}?output_format=mp3_44100_128", service);
        request.Content = JsonContent.Create(new { text = ForeignWords.Strip(text), model_id = service.Model ?? DefaultModel });
        using var response = await http.SendAsync(request, cancellation);
        if (response.IsSuccessStatusCode) return await response.Content.ReadAsByteArrayAsync(cancellation);
        // out of characters or key rejected: no point retrying on every sentence
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.PaymentRequired or HttpStatusCode.TooManyRequests)
            pausedUntil = clock.GetUtcNow() + Backoff;
        logger.SpeechServiceRejected("ElevenLabs", (int)response.StatusCode);
        return null;
    }

    static HttpRequestMessage CreateRequest(HttpMethod method, string path, SpeechKeys.Service service)
    {
        var request = new HttpRequestMessage(method, BaseUrl + path);
        request.Headers.Add("xi-api-key", service.Key);
        return request;
    }
}
