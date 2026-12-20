using System.Text.Json;
using Ottavio.Desktop;
using Ottavio.Extension;
using Ottavio.Web;

var paths = AppPaths.ForCurrentUser();
Settings settings;
try { settings = Settings.Load(paths); }
catch (JsonException e)
{
    ErrorDialog.Show($"Il file delle impostazioni ha un errore alla riga {e.LineNumber + 1}:\n{paths.Settings}\n\nNei percorsi usare la barra normale, per esempio C:/Note.");
    return ExitCodes.BadSettings;
}

switch (args.FirstOrDefault() ?? "notes")
{
    case "notes": return await AppWindow.OpenAsync(Workspace.Notes, paths, settings);
    case "pc": return await AppWindow.OpenAsync(Workspace.Pc, paths, settings);
    case "serve": return await WebServer.RunAsync(paths, settings);
    case "mcp": return await McpServer.RunAsync(paths, settings);
    case "login": return ClaudeLogin.Run();
    case "install": Shortcuts.Install(autostart: args.Contains("--autostart")); return ExitCodes.Ok;
    case "uninstall": Shortcuts.Uninstall(); return ExitCodes.Ok;
    case "extension": ExtensionPackage.Create(args.ElementAtOrDefault(1) ?? "Ottavio.mcpb"); return ExitCodes.Ok;
    default: ErrorDialog.Show("Comando sconosciuto: " + args[0]); return ExitCodes.UnknownCommand;
}
