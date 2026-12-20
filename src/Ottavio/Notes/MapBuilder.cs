using System.Globalization;

namespace Ottavio.Notes;

/// <summary>Reads the notes and derives the map. The result lives in memory: nothing is written to disk.</summary>
sealed class MapBuilder(Settings settings)
{
    /// <summary>Sector of the notes at the top of the vault. It is shown on screen, hence Italian.</summary>
    public const string RootSector = "Radice";

    static readonly string[] ExcludedFolders = ["src", "node_modules"];
    static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;

    // Well-known file names, in the Italian vault convention and in English.
    static readonly HashSet<string> HomeNames = new(["INDICE", "INDEX", "HOME"], IgnoreCase);
    static readonly HashSet<string> JournalNames = new(["DIARIO", "RIPRESA", "JOURNAL", "LOG"], IgnoreCase);
    static readonly HashSet<string> SystemNames = new(["CLAUDE", "AGENTS", "ERRORI", "DA-FARE", "TODO"], IgnoreCase);
    static readonly HashSet<string> TemplateFolders = new(["modelli", "templates"], IgnoreCase);

    public NoteMap Build()
    {
        var vault = settings.ResolveNotesFolder();
        var texts = new Dictionary<string, NoteText>(IgnoreCase);
        var nodes = new List<Node>();
        foreach (var file in NoteFiles(vault))
        {
            var id = Path.GetRelativePath(vault, file).Replace('\\', '/');
            var text = new NoteText(File.ReadAllText(file));
            texts[id] = text;
            nodes.Add(NoteNode(id, text, file));
        }

        var edges = new HashSet<Edge>();
        AddLinks(nodes, texts, edges);
        AddFolders(nodes, edges);
        return new NoteMap(Path.GetFileName(vault), ToMinute(DateTime.Now), nodes, [.. edges]);
    }

    static IEnumerable<string> NoteFiles(string vault) => Directory
        .EnumerateFiles(vault, "*.md", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true })
        .Where(f => !Path.GetRelativePath(vault, f).Split('\\').Any(part => part.StartsWith('.') || ExcludedFolders.Contains(part)))
        .Order(IgnoreCase);

    Node NoteNode(string id, NoteText text, string file)
    {
        var parts = id.Split('/');
        var sector = Sector(parts[..^1]);
        var name = Path.GetFileNameWithoutExtension(file);
        var kind = Kind(name, sector);
        return new Node
        {
            Id = id,
            // many folders have their own CLAUDE.md or DIARIO.md: the folder name tells them apart
            Title = kind is NodeKinds.Journal or NodeKinds.System && parts.Length > 1 ? $"{name} · {parts[^2]}" : name,
            Path = id,
            Sector = sector,
            Folder = string.Join('/', parts[..^1]),
            Kind = kind,
            Type = text.Type,
            Tags = text.Tags,
            Words = text.Words,
            Created = text.Date is { Length: > 0 } date ? date + "T00:00" : ToMinute(File.GetCreationTime(file)),
            Modified = ToMinute(File.GetLastWriteTime(file)),
            Preview = text.Preview,
        };
    }

    string Sector(string[] folders) => folders switch
    {
        [] => RootSector,
        [var first, var second, ..] when settings.SectorFolders.Contains(first) => $"{first}/{second}",
        [var first, ..] => first,
    };

    static string Kind(string name, string sector) => name switch
    {
        _ when HomeNames.Contains(name) && sector == RootSector => NodeKinds.Home,
        _ when JournalNames.Contains(name) => NodeKinds.Journal,
        _ when SystemNames.Contains(name) => NodeKinds.System,
        _ => TemplateFolders.Contains(sector) ? NodeKinds.Template : NodeKinds.Note,
    };

    static void AddLinks(List<Node> nodes, Dictionary<string, NoteText> texts, HashSet<Edge> edges)
    {
        var byPath = nodes.ToDictionary(n => n.Id, n => n.Id, IgnoreCase);
        var byName = nodes.GroupBy(n => Path.GetFileNameWithoutExtension(n.Id), IgnoreCase).ToDictionary(g => g.Key, g => g.First().Id, IgnoreCase);

        foreach (var node in nodes)
        {
            var cited = texts[node.Id].MarkdownLinks
                .Select(link => byPath.GetValueOrDefault(Combine(node.Folder, link)) ?? byPath.GetValueOrDefault(Combine("", link)))
                .Concat(texts[node.Id].WikiLinks.Select(wiki =>
                {
                    var name = wiki.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ? wiki[..^3] : wiki;
                    return byPath.GetValueOrDefault(name + ".md") ?? byName.GetValueOrDefault(name.Split('/')[^1]);
                }));
            foreach (var target in cited)
                if (target is not null && target != node.Id) edges.Add(new Edge(node.Id, target, EdgeKinds.Link));
        }
    }

    /// <summary>Resolves "../garden/plan.md" against a folder; empty when the path leaves the vault.</summary>
    static string Combine(string folder, string relative)
    {
        var parts = new List<string>(folder.Split('/', StringSplitOptions.RemoveEmptyEntries));
        foreach (var part in relative.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            if (part == ".") continue;
            if (part != "..") { parts.Add(part); continue; }
            if (parts.Count == 0) return "";
            parts.RemoveAt(parts.Count - 1);
        }
        return string.Join('/', parts);
    }

    void AddFolders(List<Node> nodes, HashSet<Edge> edges)
    {
        var home = nodes.Find(n => n.Kind == NodeKinds.Home)?.Id;
        var folders = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var node in nodes.Where(n => n.Folder.Length > 0))
        {
            edges.Add(new Edge(node.Id, FolderId(node.Folder), EdgeKinds.Structure));
            for (var f = node.Folder; f.Length > 0; f = Parent(f)) folders.Add(f);
        }
        foreach (var folder in folders)
        {
            var parts = folder.Split('/');
            nodes.Add(new Node
            {
                Id = FolderId(folder),
                Title = parts[^1],
                Path = folder,
                Folder = folder,
                Kind = NodeKinds.Folder,
                Sector = Sector(parts),
                Depth = parts.Length,
            });
            var above = Parent(folder) is { Length: > 0 } parent ? FolderId(parent) : home;
            if (above is not null) edges.Add(new Edge(FolderId(folder), above, EdgeKinds.Structure));
        }
    }

    static string FolderId(string path) => "dir:" + path;
    static string Parent(string folder) => folder.LastIndexOf('/') is >= 0 and var i ? folder[..i] : "";
    static string ToMinute(DateTime time) => time.ToString("yyyy-MM-ddTHH:mm", CultureInfo.InvariantCulture);
}
