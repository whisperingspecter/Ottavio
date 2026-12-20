namespace Ottavio.Web;

/// <summary>When the notes page is in front, it answers a plain «Ottavio», not the PC page.</summary>
sealed class FocusTracker(TimeProvider clock)
{
    static readonly TimeSpan Validity = TimeSpan.FromSeconds(30);
    DateTimeOffset? seen;

    public bool NotesInFront => seen is { } at && clock.GetUtcNow() - at < Validity;

    public void Report(bool notesFocused) => seen = notesFocused ? clock.GetUtcNow() : null;
}
