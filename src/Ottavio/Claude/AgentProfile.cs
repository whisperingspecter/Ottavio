namespace Ottavio.Claude;

/// <summary>What Claude may do in each workspace: working folder, permissions and prompts.</summary>
sealed class AgentProfile(Workspace workspace, Settings settings)
{
    public const string DefaultModel = "sonnet";
    static readonly string[] StreamJson = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
    static readonly string[] Models = ["haiku", "sonnet", "opus"];
    static readonly string[] ReadOnlyTools = ["Read", "Glob", "Grep", "WebSearch", "WebFetch"];
    static readonly string[] WriteTools = ["Edit", "Write"];

    public Workspace Workspace => workspace;
    public TimeSpan MaxTurnDuration => TimeSpan.FromMinutes(workspace == Workspace.Pc ? 20 : 6);
    public string WorkingFolder => workspace == Workspace.Pc ? UserProfile : settings.ResolveNotesFolder();
    static string UserProfile => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    /// <summary>Only known model aliases reach the command line.</summary>
    public static string Model(string? requested) => Models.Contains(requested) ? requested! : DefaultModel;

    public IReadOnlyList<string> Arguments(string model, bool allowWrites, string? resumeSession)
    {
        List<string> args = [.. StreamJson, "--strict-mcp-config", "--permission-prompts", "none", "--model", model];
        if (workspace == Workspace.Pc) args.AddRange(["--permission-mode", "auto"]);
        else
        {
            // no shell at all: read-only tools, plus editing when the user has switched it on
            string[] tools = [.. ReadOnlyTools, .. allowWrites ? WriteTools : []];
            args.AddRange(["--restricted", "--permission-mode", allowWrites ? "acceptEdits" : "dontAsk",
                "--tools", string.Join(',', tools), "--allowedTools", string.Join(' ', tools)]);
        }
        args.AddRange(["--append-system-prompt", SystemPrompt(allowWrites)]);
        if (resumeSession is not null) args.AddRange(["--resume", resumeSession]);
        return args;
    }

    string SystemPrompt(bool allowWrites)
    {
        string[] parts = workspace == Workspace.Pc
            ? [Prompt("pc"), Prompt("style"), $"User folder: {UserProfile}. Notes folder: {settings.ResolveNotesFolder()}."]
            : [Prompt("notes"), Prompt(allowWrites ? "notes-write" : "notes-readonly"), Prompt("style"),
               $"Programs you may open: {string.Join(", ", settings.Programs.Keys)}."];
        return string.Join("\n\n", parts);
    }

    static string Prompt(string name) => EmbeddedText.Read("Prompts." + name).Trim();
}
