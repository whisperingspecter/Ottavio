namespace Ottavio.Voce;

/// <summary>Mette insieme i servizi vocali: se quello scelto non risponde prova gli altri.</summary>
sealed class Voci(IEnumerable<IVoce> servizi, ILogger<Voci> registro)
{
    const int TestoMassimo = 1500;

    public async Task<IReadOnlyList<VoceDisponibile>> ElencoAsync(CancellationToken fine)
    {
        var tutte = new List<VoceDisponibile>();
        foreach (var servizio in servizi)
            tutte.AddRange(await ProvaAsync(() => servizio.VociAsync(fine)) ?? []);
        return tutte;
    }

    public async Task<byte[]?> LeggiAsync(string testo, string voce, CancellationToken fine)
    {
        if (testo.Length > TestoMassimo) testo = testo[..TestoMassimo];
        foreach (var servizio in servizi.OrderByDescending(s => voce.StartsWith(s.Prefisso, StringComparison.Ordinal)))
        {
            // l'identificativo di una voce vale solo per il suo servizio
            var nome = voce.StartsWith(servizio.Prefisso, StringComparison.Ordinal) ? voce : servizio.Prefisso;
            if (await ProvaAsync(() => servizio.LeggiAsync(testo, nome, fine)) is { Length: > 0 } audio) return audio;
        }
        return null;
    }

    async Task<T?> ProvaAsync<T>(Func<Task<T>> azione) where T : class?
    {
        try { return await azione(); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            registro.ServizioVocaleIrraggiungibile(e.GetType().Name);
            return null;
        }
    }
}
