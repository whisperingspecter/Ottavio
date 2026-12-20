namespace Ottavio.Voce;

sealed record VoceDisponibile(string Nome, string Etichetta, string Gruppo);

/// <summary>Un servizio esterno di sintesi vocale. Facoltativo: senza chiavi si usano le voci di Edge.</summary>
interface IVoce
{
    /// <summary>Inizio dei nomi delle sue voci, per sapere a chi chiedere.</summary>
    string Prefisso { get; }
    Task<IReadOnlyList<VoceDisponibile>> VociAsync(CancellationToken fine);

    /// <summary>Audio MP3, o null se il servizio non risponde. Il testo può contenere parole come {en|feedback}.</summary>
    Task<byte[]?> LeggiAsync(string testo, string voce, CancellationToken fine);
}
