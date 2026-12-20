using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Ottavio.Avvio;
using Ottavio.Base;

namespace Ottavio.Estensione;

/// <summary>
/// Ponte verso l'app Claude: riceve i comandi sullo standard input (protocollo MCP, una riga JSON per messaggio)
/// e li passa a Ottavio. Le richieste lunghe continuano in sottofondo e l'esito si chiede dopo.
/// </summary>
sealed class ServerMcp(Func<Ambito, string, bool, Task<ClienteOttavio.Risposta>> chiedi, Func<Ambito, Task> ferma, TimeSpan attesa)
{
    static readonly JsonSerializerOptions Formato = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    Task<ClienteOttavio.Risposta>? ultima;

    public static async Task<int> EseguiAsync(Percorsi percorsi, Impostazioni impostazioni)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(25) };
        var cliente = new ClienteOttavio(percorsi, impostazioni, http);
        var server = new ServerMcp(async (ambito, testo, scrittura) => await Finestra.AccendiAsync(impostazioni)
            ? await cliente.ChiediAsync(ambito, testo, scrittura) : new("Ottavio non si avvia.", true), cliente.FermaAsync, TimeSpan.FromSeconds(40));
        using var entrata = new StreamReader(Console.OpenStandardInput());
        await using var uscita = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true, NewLine = "\n" };
        await server.AscoltaAsync(entrata, uscita);
        return 0;
    }

    public async Task AscoltaAsync(TextReader entrata, TextWriter uscita)
    {
        var inCorso = new List<Task>();
        using var scrittura = new SemaphoreSlim(1);
        while (await entrata.ReadLineAsync() is { } riga)
        {
            inCorso.RemoveAll(t => t.IsCompleted);
            inCorso.Add(GestisciAsync(riga));   // in parallelo: «stop» deve arrivare mentre un'altra richiesta lavora
        }
        await Task.WhenAll(inCorso);

        async Task GestisciAsync(string riga)
        {
            if (await RispondiAsync(riga) is not { } risposta) return;
            await scrittura.WaitAsync();
            try { await uscita.WriteLineAsync(risposta.ToJsonString(Formato)); }
            finally { scrittura.Release(); }
        }
    }

    async Task<JsonObject?> RispondiAsync(string riga)
    {
        JsonNode? messaggio;
        try { messaggio = JsonNode.Parse(riga); }
        catch (JsonException) { return null; }
        if (messaggio?["id"] is not { } id) return null;   // notifica: nessuna risposta
        var risposta = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id.DeepClone() };
        JsonObject? esito = (string?)messaggio["method"] switch
        {
            "initialize" => new()
            {
                ["protocolVersion"] = messaggio["params"]?["protocolVersion"]?.DeepClone() ?? "2025-06-18",
                ["capabilities"] = new JsonObject { ["tools"] = new JsonObject() },
                ["serverInfo"] = new JsonObject { ["name"] = "ottavio", ["version"] = "1.0.0" },
            },
            "ping" => [],
            "tools/list" => new() { ["tools"] = Strumenti() },
            "tools/call" => await ChiamaAsync((string?)messaggio["params"]?["name"], messaggio["params"]?["arguments"]),
            _ => null,
        };
        if (esito is not null) risposta["result"] = esito;
        else risposta["error"] = new JsonObject { ["code"] = -32601, ["message"] = "Metodo non supportato" };
        return risposta;
    }

    async Task<JsonObject> ChiamaAsync(string? nome, JsonNode? argomenti)
    {
        var testo = (string?)argomenti?["richiesta"] ?? "";
        var (messaggio, errore) = nome switch
        {
            "ottavio_pc" => await AvviaAsync(Ambito.Pc, testo, false),
            "ottavio_note" => await AvviaAsync(Ambito.Note, testo, (bool?)argomenti?["modifica"] ?? false),
            "ottavio_esito" => ultima is null ? new("Nessuna richiesta in corso.", false) : await AspettaAsync(ultima),
            "ottavio_stop" => await FermaTuttoAsync(),
            _ => new ClienteOttavio.Risposta("Strumento sconosciuto.", true),
        };
        return new() { ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = messaggio }), ["isError"] = errore };
    }

    async Task<ClienteOttavio.Risposta> AvviaAsync(Ambito ambito, string testo, bool scrittura) =>
        string.IsNullOrWhiteSpace(testo) ? new("Richiesta vuota.", true) : await AspettaAsync(ultima = chiedi(ambito, testo, scrittura));

    async Task<ClienteOttavio.Risposta> AspettaAsync(Task<ClienteOttavio.Risposta> lavoro) =>
        await Task.WhenAny(lavoro, Task.Delay(attesa)) == lavoro ? await lavoro : new("Sto ancora lavorando. Chieda l'esito tra poco con ottavio_esito.", false);

    async Task<ClienteOttavio.Risposta> FermaTuttoAsync()
    {
        try { await Task.WhenAll(ferma(Ambito.Pc), ferma(Ambito.Note)); }
        catch (HttpRequestException) { /* se è spento non c'è niente da fermare */ }
        return new("Fermato.", false);
    }

    static JsonArray Strumenti()
    {
        const string Richiesta = """{"type":"object","properties":{"richiesta":{"type":"string","description":"La richiesta dell'utente, in italiano."}},"required":["richiesta"]}""";
        const string ConModifica = """{"type":"object","properties":{"richiesta":{"type":"string"},"modifica":{"type":"boolean","description":"true per poter scrivere nelle note"}},"required":["richiesta"]}""";
        const string Niente = """{"type":"object","properties":{}}""";
        return
        [
            Strumento("ottavio_pc", "Esegue sul computer Windows dell'utente una richiesta in linguaggio naturale: programmi, siti, file, stato del sistema. Per azioni distruttive o irreversibili chiedi prima conferma all'utente.", Richiesta),
            Strumento("ottavio_note", "Interroga o aggiorna le note Obsidian dell'utente. Usa modifica=true solo se chiede di creare o cambiare note.", ConModifica),
            Strumento("ottavio_esito", "Restituisce l'esito dell'ultima richiesta ancora in corso.", Niente),
            Strumento("ottavio_stop", "Ferma subito il lavoro in corso.", Niente),
        ];
        static JsonObject Strumento(string nome, string descrizione, string schema) =>
            new() { ["name"] = nome, ["description"] = descrizione, ["inputSchema"] = JsonNode.Parse(schema) };
    }
}
