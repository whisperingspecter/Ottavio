namespace Ottavio.Core;

/// <summary>Where personal files live: always outside the program folder.</summary>
sealed class AppPaths
{
    public AppPaths(string dataFolder)
    {
        Data = Path.GetFullPath(dataFolder);
        Directory.CreateDirectory(Data);
    }

    public string Data { get; }
    public string Settings => Path.Combine(Data, "settings.json");
    public string SpeechKeys => Path.Combine(Data, "voices.json");
    public string Log => Path.Combine(Data, "ottavio.log");
    public string EdgeProfile => Path.Combine(Data, "Edge");
    public string Token(Workspace workspace) => Path.Combine(Data, $"token-{workspace.Slug()}.txt");

    /// <summary>OTTAVIO_DATA lets you try the program without touching your real data.</summary>
    public static AppPaths ForCurrentUser() => new(
        Environment.GetEnvironmentVariable("OTTAVIO_DATA") is { Length: > 0 } custom
            ? custom
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ottavio"));
}
