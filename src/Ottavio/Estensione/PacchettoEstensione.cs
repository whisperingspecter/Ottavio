using System.IO.Compression;
using System.Text.Json;

namespace Ottavio.Estensione;

/// <summary>Crea il file .mcpb che collega l'app Claude a questo programma.</summary>
static class PacchettoEstensione
{
    static readonly JsonSerializerOptions Formato = new() { WriteIndented = true };

    public static void Crea(string file)
    {
        var programma = Environment.ProcessPath!;
        using var zip = new ZipArchive(File.Create(file), ZipArchiveMode.Create);
        using (var manifesto = zip.CreateEntry("manifest.json").Open())
            JsonSerializer.Serialize(manifesto, new
            {
                manifest_version = "0.2",
                name = "ottavio",
                display_name = "Ottavio",
                version = "1.0.0",
                description = "Collega l'app Claude a Ottavio, il maggiordomo digitale di questo PC.",
                author = new { name = "whisperingspecter" },
                icon = "icona.png",
                server = new { type = "binary", entry_point = "avvio.txt", mcp_config = new { command = programma, args = new[] { "mcp" } } },
                compatibility = new { platforms = new[] { "win32" } },
            }, Formato);
        zip.CreateEntryFromFile(Path.Combine(AppContext.BaseDirectory, "Risorse", "icona.png"), "icona.png");
        using var nota = new StreamWriter(zip.CreateEntry("avvio.txt").Open());
        nota.Write("Il programma vero sta fuori dal pacchetto: " + programma);
    }
}
