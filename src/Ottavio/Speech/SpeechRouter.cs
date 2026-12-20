using System.Text.Json;

namespace Ottavio.Speech;

/// <summary>Puts the speech services together: if the chosen one fails, the others are tried.</summary>
sealed class SpeechRouter(IEnumerable<ITextToSpeech> services, ILogger<SpeechRouter> logger)
{
    const int MaxTextLength = 1500;

    public async Task<IReadOnlyList<VoiceOption>> ListVoicesAsync(CancellationToken cancellation)
    {
        var all = new List<VoiceOption>();
        foreach (var service in services)
            all.AddRange(await TryAsync(() => service.ListVoicesAsync(cancellation)) ?? []);
        return all;
    }

    public async Task<byte[]?> SynthesizeAsync(string text, string voice, CancellationToken cancellation)
    {
        if (text.Length > MaxTextLength) text = text[..MaxTextLength];
        foreach (var service in services.OrderByDescending(s => voice.StartsWith(s.Prefix, StringComparison.Ordinal)))
        {
            // a voice id is only meaningful to its own service; the others get their default voice
            var id = voice.StartsWith(service.Prefix, StringComparison.Ordinal) ? voice : service.Prefix;
            if (await TryAsync(() => service.SynthesizeAsync(text, id, cancellation)) is { Length: > 0 } audio) return audio;
        }
        return null;
    }

    async Task<T?> TryAsync<T>(Func<Task<T>> action) where T : class?
    {
        try { return await action(); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            logger.SpeechServiceUnreachable(e.GetType().Name);
            return null;
        }
    }
}
