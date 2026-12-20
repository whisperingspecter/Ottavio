namespace Ottavio.Notes;

/// <summary>A point on the map: a note or a folder.</summary>
sealed record Node
{
    public required string Id { get; init; }
    public required string Title { get; init; }
    public required string Path { get; init; }
    public required string Sector { get; init; }
    public required string Folder { get; init; }
    public required string Kind { get; init; }
    public string Type { get; init; } = "";
    public IReadOnlyList<string> Tags { get; init; } = [];
    public int Words { get; init; }
    public string Created { get; init; } = "";
    public string Modified { get; init; } = "";
    public string Preview { get; init; } = "";
    public int Depth { get; init; }
}

/// <summary>Values of <see cref="Node.Kind"/>.</summary>
static class NodeKinds
{
    public const string Home = "home";
    public const string Note = "note";
    public const string Journal = "journal";
    public const string System = "system";
    public const string Template = "template";
    public const string Folder = "folder";
}

/// <summary>Kind "link": one note cites another. Kind "structure": a note or folder sits inside a folder.</summary>
sealed record Edge(string From, string To, string Kind);

static class EdgeKinds
{
    public const string Link = "link";
    public const string Structure = "structure";
}

sealed record NoteMap(string Vault, string GeneratedAt, IReadOnlyList<Node> Nodes, IReadOnlyList<Edge> Edges);
