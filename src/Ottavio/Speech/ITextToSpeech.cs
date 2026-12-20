namespace Ottavio.Speech;

sealed record VoiceOption(string Id, string Label, string Group);

/// <summary>An external text-to-speech service. Optional: without keys the page uses Edge's own voices.</summary>
interface ITextToSpeech
{
    /// <summary>Prefix of this service's voice ids, used to route a request.</summary>
    string Prefix { get; }

    Task<IReadOnlyList<VoiceOption>> ListVoicesAsync(CancellationToken cancellation);

    /// <summary>MP3 audio, or null if the service does not answer. The text may mark words like {en|feedback}.</summary>
    Task<byte[]?> SynthesizeAsync(string text, string voice, CancellationToken cancellation);
}
