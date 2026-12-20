using System.IO.Compression;
using System.Text.Json;

namespace Ottavio.Extension;

/// <summary>Builds the .mcpb file that connects the Claude desktop app to this program.</summary>
static class ExtensionPackage
{
    static readonly JsonSerializerOptions Format = new() { WriteIndented = true };

    public static void Create(string file)
    {
        var executable = Environment.ProcessPath!;
        using var zip = new ZipArchive(File.Create(file), ZipArchiveMode.Create);
        using (var manifest = zip.CreateEntry("manifest.json").Open())
            JsonSerializer.Serialize(manifest, new
            {
                manifest_version = "0.2",
                name = "ottavio",
                display_name = "Ottavio",
                version = "1.0.0",
                description = "Collega l'app Claude a Ottavio, il maggiordomo digitale di questo PC.",
                author = new { name = "whisperingspecter" },
                icon = "icon.png",
                server = new { type = "binary", entry_point = "readme.txt", mcp_config = new { command = executable, args = new[] { "mcp" } } },
                compatibility = new { platforms = new[] { "win32" } },
            }, Format);
        zip.CreateEntryFromFile(Path.Combine(AppContext.BaseDirectory, "Assets", "icon.png"), "icon.png");
        using var readme = new StreamWriter(zip.CreateEntry("readme.txt").Open());
        readme.Write("The real program lives outside this package: " + executable);
    }
}
