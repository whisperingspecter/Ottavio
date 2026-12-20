namespace Ottavio.Core;

/// <summary>Ottavio's two jobs. Each one has its own page, its own Claude permissions and its own access token.</summary>
enum Workspace { Notes, Pc }

static class WorkspaceExtensions
{
    /// <summary>The name used in URLs and file names.</summary>
    public static string Slug(this Workspace workspace) => workspace == Workspace.Pc ? "pc" : "notes";
}
