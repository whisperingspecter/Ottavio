using System.Text.Json;

namespace Ottavio.Speech;

/// <summary>
/// Keys for the speech services, read from voices.json in the data folder on every use, so edits apply at once:
/// { "elevenLabs": { "key": "…" }, "azure": { "key": "…", "region": "westeurope" } }
/// </summary>
sealed class SpeechKeys(AppPaths paths, ILogger<SpeechKeys> logger)
{
    public sealed record Service(string? Key, string? Region = null, string? Model = null);
    sealed record FileContent(Service? ElevenLabs, Service? Azure);

    public Service? ElevenLabs => Valid(ReadFile()?.ElevenLabs);

    /// <summary>The region ends up in a host name, so it must be a plain word.</summary>
    public Service? Azure => Valid(ReadFile()?.Azure) is { Region: { Length: > 0 } region } service && region.All(char.IsAsciiLetterOrDigit) ? service : null;

    static Service? Valid(Service? service) => string.IsNullOrWhiteSpace(service?.Key) ? null : service;

    FileContent? ReadFile()
    {
        if (!File.Exists(paths.SpeechKeys)) return null;
        try { return JsonSerializer.Deserialize<FileContent>(File.ReadAllText(paths.SpeechKeys), JsonSerializerOptions.Web); }
        catch (Exception e) when (e is JsonException or IOException) { logger.SpeechKeysUnreadable(); return null; }
    }
}
