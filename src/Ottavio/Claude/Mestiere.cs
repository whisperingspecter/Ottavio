using Ottavio.Base;

namespace Ottavio.Claude;

/// <summary>Cosa può fare Claude in ciascun ambito: cartella, permessi e istruzioni.</summary>
sealed class Mestiere(Ambito ambito, Impostazioni impostazioni)
{
    static readonly string[] Comuni = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
    static readonly string[] Modelli = ["haiku", "sonnet", "opus"];

    public Ambito Ambito => ambito;
    public TimeSpan TempoMassimo => TimeSpan.FromMinutes(ambito == Ambito.Pc ? 20 : 6);
    public string Cartella => ambito == Ambito.Pc ? Utente : impostazioni.CartellaNote();
    static string Utente => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    public static string Modello(string? richiesto) => Modelli.Contains(richiesto) ? richiesto! : "sonnet";

    public IReadOnlyList<string> Argomenti(string modello, bool scrittura, string? riprendi)
    {
        List<string> a = [.. Comuni, "--strict-mcp-config", "--permission-prompts", "none", "--model", modello];
        if (ambito == Ambito.Pc) a.AddRange(["--permission-mode", "auto"]);
        else
        {
            // niente comandi di sistema: solo lettura, più la scrittura se l'utente l'ha accesa
            string[] strumenti = ["Read", "Glob", "Grep", "WebSearch", "WebFetch", .. scrittura ? ["Edit", "Write"] : Array.Empty<string>()];
            a.AddRange(["--restricted", "--permission-mode", scrittura ? "acceptEdits" : "dontAsk",
                "--tools", string.Join(',', strumenti), "--allowedTools", string.Join(' ', strumenti)]);
        }
        a.AddRange(["--append-system-prompt", Istruzioni(scrittura)]);
        if (riprendi is not null) a.AddRange(["--resume", riprendi]);
        return a;
    }

    string Istruzioni(bool scrittura)
    {
        string[] parti = ambito == Ambito.Pc
            ? [Testo("pc"), Testo("stile"), $"Cartella utente: {Utente}. Cartella delle note: {impostazioni.CartellaNote()}."]
            : [Testo("note"), Testo(scrittura ? "note-scrittura" : "note-lettura"), Testo("stile"),
               $"Programmi che può aprire: {string.Join(", ", impostazioni.Programmi.Keys)}."];
        return string.Join("\n\n", parti);
    }

    static string Testo(string nome) => Risorsa.Leggi("Istruzioni." + nome).Trim();
}
