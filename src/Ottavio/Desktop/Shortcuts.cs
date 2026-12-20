using static System.Environment;

namespace Ottavio.Desktop;

/// <summary>Desktop and Start menu shortcuts and, only when asked, start with Windows.</summary>
static class Shortcuts
{
    static readonly (string Name, string Command, string Icon, string Hotkey)[] Pages =
    [
        ("Ottavio", "notes", "notes.ico", "CTRL+ALT+O"),
        ("Ottavio PC", "pc", "pc.ico", "CTRL+ALT+P"),
    ];

    static string Autostart => Path.Combine(GetFolderPath(SpecialFolder.Startup), "Ottavio server.lnk");
    static IEnumerable<string> Folders => [GetFolderPath(SpecialFolder.DesktopDirectory), GetFolderPath(SpecialFolder.Programs)];

    public static void Install(bool autostart)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!)!;
        foreach (var folder in Folders)
            foreach (var page in Pages)
                Create(Path.Combine(folder, page.Name + ".lnk"), page.Command, page.Icon, page.Hotkey);
        if (autostart) Create(Autostart, "serve", "notes.ico", "");

        void Create(string file, string command, string icon, string hotkey)
        {
            var shortcut = shell.CreateShortcut(file);
            shortcut.TargetPath = ProcessPath!;
            shortcut.Arguments = command;
            shortcut.WorkingDirectory = AppContext.BaseDirectory;
            shortcut.IconLocation = Path.Combine(AppContext.BaseDirectory, "Assets", icon);
            if (hotkey.Length > 0) shortcut.Hotkey = hotkey;
            shortcut.Save();
        }
    }

    public static void Uninstall()
    {
        foreach (var folder in Folders)
            foreach (var page in Pages) File.Delete(Path.Combine(folder, page.Name + ".lnk"));
        File.Delete(Autostart);
    }
}
