using static System.Environment;

namespace Ottavio.Avvio;

/// <summary>Icone sul desktop e nel menu Start e, solo se richiesto, avvio con Windows.</summary>
static class Installatore
{
    static readonly (string Nome, string Argomento, string Icona, string Tasti)[] Pagine =
    [
        ("Ottavio", "note", "note.ico", "CTRL+ALT+O"),
        ("Ottavio PC", "pc", "pc.ico", "CTRL+ALT+P"),
    ];

    static string Servizio => Path.Combine(GetFolderPath(SpecialFolder.Startup), "Ottavio servizio.lnk");
    static IEnumerable<string> Cartelle => [GetFolderPath(SpecialFolder.DesktopDirectory), GetFolderPath(SpecialFolder.Programs)];

    public static void Installa(bool conWindows)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!)!;
        foreach (var cartella in Cartelle)
            foreach (var p in Pagine)
                Crea(Path.Combine(cartella, p.Nome + ".lnk"), p.Argomento, p.Icona, p.Tasti);
        if (conWindows) Crea(Servizio, "servi", "note.ico", "");

        void Crea(string file, string argomento, string icona, string tasti)
        {
            var collegamento = shell.CreateShortcut(file);
            collegamento.TargetPath = ProcessPath!;
            collegamento.Arguments = argomento;
            collegamento.WorkingDirectory = AppContext.BaseDirectory;
            collegamento.IconLocation = Path.Combine(AppContext.BaseDirectory, "Risorse", icona);
            if (tasti.Length > 0) collegamento.Hotkey = tasti;
            collegamento.Save();
        }
    }

    public static void Disinstalla()
    {
        foreach (var cartella in Cartelle)
            foreach (var p in Pagine) File.Delete(Path.Combine(cartella, p.Nome + ".lnk"));
        File.Delete(Servizio);
    }
}
