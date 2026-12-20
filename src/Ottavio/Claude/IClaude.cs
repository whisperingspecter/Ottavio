using System.Threading.Channels;

namespace Ottavio.Claude;

/// <summary>Claude Code visto dal resto del programma: nei test se ne usa uno finto.</summary>
interface IClaude
{
    Task<StatoClaude> StatoAsync(bool ricontrolla = false);
    ISessioneClaude Avvia(string cartella, IReadOnlyList<string> argomenti);
}

sealed record StatoClaude(bool Trovato, bool Collegato);

/// <summary>Un processo che resta acceso: una riga JSON per messaggio, in entrata e in uscita.</summary>
interface ISessioneClaude : IDisposable
{
    bool Attiva { get; }
    ChannelReader<string> Righe { get; }
    Task InviaAsync(object messaggio);
}
