using System.Collections.Concurrent;

namespace Ottavio.Base;

/// <summary>Testi inclusi nel programma: pagine e istruzioni per Claude.</summary>
static class Risorsa
{
    static readonly ConcurrentDictionary<string, string> Lette = new();

    public static string Leggi(string nome) => Lette.GetOrAdd(nome, static n =>
    {
        using var flusso = typeof(Risorsa).Assembly.GetManifestResourceStream(n)
            ?? throw new InvalidOperationException($"Risorsa mancante: {n}");
        using var lettore = new StreamReader(flusso);
        return lettore.ReadToEnd();
    });
}
