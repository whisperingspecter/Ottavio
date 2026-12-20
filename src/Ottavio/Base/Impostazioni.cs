using System.Text.Encodings.Web;
using System.Text.Json;

namespace Ottavio.Base;

sealed record Impostazioni
{
    static readonly JsonSerializerOptions Formato = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    /// <summary>Cartella delle note. Vuota = le note inventate di prova.</summary>
    public string Note { get; init; } = "";

    public int Porta { get; init; } = 5320;

    /// <summary>Cartelle in cui ogni sottocartella è un settore a sé nella mappa.</summary>
    public string[] CartelleConSettori { get; init; } = ["lavoro"];

    /// <summary>Gli unici programmi che la pagina delle note può aprire.</summary>
    public Dictionary<string, string> Programmi { get; init; } = new()
    {
        ["calcolatrice"] = "calc.exe",
        ["blocco note"] = "notepad.exe",
        ["esplora file"] = "explorer.exe",
        ["obsidian"] = "obsidian://open",
        ["impostazioni"] = "ms-settings:",
    };

    public string CartellaNote() => Path.TrimEndingDirectorySeparator(
        Path.GetFullPath(Note is { Length: > 0 } ? Note : Path.Combine(AppContext.BaseDirectory, "vault-demo")));

    /// <summary>La prima volta scrive il file con i valori iniziali, così si vede cosa si può cambiare.</summary>
    public static Impostazioni Carica(Percorsi percorsi)
    {
        if (File.Exists(percorsi.Impostazioni))
            return JsonSerializer.Deserialize<Impostazioni>(File.ReadAllText(percorsi.Impostazioni), Formato) ?? new();
        var iniziali = new Impostazioni();
        File.WriteAllText(percorsi.Impostazioni, JsonSerializer.Serialize(iniziali, Formato));
        return iniziali;
    }
}
