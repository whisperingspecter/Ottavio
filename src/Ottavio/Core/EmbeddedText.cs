using System.Collections.Concurrent;

namespace Ottavio.Core;

/// <summary>Text files compiled into the program: the pages and Claude's prompts.</summary>
static class EmbeddedText
{
    static readonly ConcurrentDictionary<string, string> Cache = new();

    public static string Read(string name) => Cache.GetOrAdd(name, static n =>
    {
        using var stream = typeof(EmbeddedText).Assembly.GetManifestResourceStream(n)
            ?? throw new InvalidOperationException($"Missing embedded resource: {n}");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    });
}
