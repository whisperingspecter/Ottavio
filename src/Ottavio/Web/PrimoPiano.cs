namespace Ottavio.Web;

/// <summary>Se la pagina delle note è davanti, è lei a rispondere a «Ottavio», non quella del PC.</summary>
sealed class PrimoPiano(TimeProvider orologio)
{
    static readonly TimeSpan Validita = TimeSpan.FromSeconds(30);
    DateTimeOffset? visto;

    public bool NoteDavanti => visto is { } v && orologio.GetUtcNow() - v < Validita;
    public void Segna(bool attivo) => visto = attivo ? orologio.GetUtcNow() : null;
}
