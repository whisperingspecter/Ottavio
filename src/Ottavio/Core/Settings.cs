using System.Text.Encodings.Web;
using System.Text.Json;

namespace Ottavio.Core;

sealed record Settings
{
    static readonly JsonSerializerOptions Format = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    /// <summary>The notes folder. Empty means the bundled demo vault.</summary>
    public string NotesFolder { get; init; } = "";

    public int Port { get; init; } = 5320;

    /// <summary>Folders whose subfolders each become a sector of their own on the map.</summary>
    public string[] SectorFolders { get; init; } = ["lavoro"];

    /// <summary>
    /// The only programs the notes page may launch, keyed by the name the user says out loud.
    /// The keys are Italian because the voice commands are.
    /// </summary>
    public Dictionary<string, string> Programs { get; init; } = new()
    {
        ["calcolatrice"] = "calc.exe",
        ["blocco note"] = "notepad.exe",
        ["esplora file"] = "explorer.exe",
        ["obsidian"] = "obsidian://open",
        ["impostazioni"] = "ms-settings:",
    };

    public string ResolveNotesFolder() => Path.TrimEndingDirectorySeparator(
        Path.GetFullPath(NotesFolder is { Length: > 0 } ? NotesFolder : Path.Combine(AppContext.BaseDirectory, "vault-demo")));

    /// <summary>On first run the file is written with the defaults, so users can see what they can change.</summary>
    public static Settings Load(AppPaths paths)
    {
        if (File.Exists(paths.Settings))
            return JsonSerializer.Deserialize<Settings>(File.ReadAllText(paths.Settings), Format) ?? new();
        var defaults = new Settings();
        File.WriteAllText(paths.Settings, JsonSerializer.Serialize(defaults, Format));
        return defaults;
    }
}
