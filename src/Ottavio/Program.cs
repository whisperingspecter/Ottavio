using System.Text.Json;
using Ottavio.Avvio;
using Ottavio.Base;
using Ottavio.Estensione;
using Ottavio.Web;

var percorsi = Percorsi.DiQuestoUtente();
Impostazioni impostazioni;
try { impostazioni = Impostazioni.Carica(percorsi); }
catch (JsonException e)
{
    Avviso.Mostra($"Il file delle impostazioni ha un errore alla riga {e.LineNumber + 1}:\n{percorsi.Impostazioni}\n\nNei percorsi usare la barra normale, per esempio C:/Note.");
    return 4;
}

switch (args.FirstOrDefault() ?? "note")
{
    case "note": return await Finestra.ApriAsync(Ambito.Note, percorsi, impostazioni);
    case "pc": return await Finestra.ApriAsync(Ambito.Pc, percorsi, impostazioni);
    case "servi": return await Server.EseguiAsync(percorsi, impostazioni);
    case "mcp": return await ServerMcp.EseguiAsync(percorsi, impostazioni);
    case "collega": return Collegamento.Accedi();
    case "installa": Installatore.Installa(conWindows: args.Contains("--con-windows")); return 0;
    case "disinstalla": Installatore.Disinstalla(); return 0;
    case "estensione": PacchettoEstensione.Crea(args.ElementAtOrDefault(1) ?? "Ottavio.mcpb"); return 0;
    default: Avviso.Mostra("Comando sconosciuto: " + args[0]); return 2;
}
