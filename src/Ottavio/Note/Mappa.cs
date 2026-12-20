namespace Ottavio.Note;

/// <summary>Un punto della mappa: una nota o una cartella.</summary>
sealed record Nodo
{
    public required string Id { get; init; }
    public required string Titolo { get; init; }
    public required string Percorso { get; init; }
    public required string Settore { get; init; }
    public required string Cartella { get; init; }
    public required string Genere { get; init; }
    public string Tipo { get; init; } = "";
    public IReadOnlyList<string> Etichette { get; init; } = [];
    public int Parole { get; init; }
    public string Creata { get; init; } = "";
    public string Modificata { get; init; } = "";
    public string Anteprima { get; init; } = "";
    public int Livello { get; init; }
}

/// <summary>Tipo "link" = una nota ne cita un'altra; "struttura" = sta in quella cartella.</summary>
sealed record Arco(string Da, string A, string Tipo);

sealed record Mappa(string Vault, string Generata, IReadOnlyList<Nodo> Nodi, IReadOnlyList<Arco> Archi);
