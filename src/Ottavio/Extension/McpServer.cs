using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Ottavio.Desktop;

namespace Ottavio.Extension;

/// <summary>
/// Bridge to the Claude desktop app: reads MCP requests from standard input (JSON-RPC, one message per line)
/// and hands them to Ottavio. Long requests keep running in the background; their result is fetched later.
/// </summary>
sealed class McpServer(Func<Workspace, string, bool, Task<OttavioClient.Reply>> ask, Func<Workspace, Task> stop, TimeSpan replyTimeout)
{
    const string ProtocolVersion = "2025-06-18";
    const int MethodNotFound = -32601;
    static readonly JsonSerializerOptions Format = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    Task<OttavioClient.Reply>? latest;

    public static async Task<int> RunAsync(AppPaths paths, Settings settings)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(25) };
        var client = new OttavioClient(paths, settings, http);
        var server = new McpServer(async (workspace, text, allowWrites) => await AppWindow.EnsureServerAsync(settings)
            ? await client.AskAsync(workspace, text, allowWrites) : new("Ottavio non si avvia.", true), client.StopAsync, TimeSpan.FromSeconds(40));
        using var input = new StreamReader(Console.OpenStandardInput());
        await using var output = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true, NewLine = "\n" };
        await server.ServeAsync(input, output);
        return ExitCodes.Ok;
    }

    public async Task ServeAsync(TextReader input, TextWriter output)
    {
        var pending = new List<Task>();
        using var writeGate = new SemaphoreSlim(1);
        while (await input.ReadLineAsync() is { } line)
        {
            pending.RemoveAll(t => t.IsCompleted);
            pending.Add(HandleAsync(line));   // concurrently: "stop" must get through while another request is working
        }
        await Task.WhenAll(pending);

        async Task HandleAsync(string line)
        {
            if (await RespondAsync(line) is not { } response) return;
            await writeGate.WaitAsync();
            try { await output.WriteLineAsync(response.ToJsonString(Format)); }
            finally { writeGate.Release(); }
        }
    }

    async Task<JsonObject?> RespondAsync(string line)
    {
        JsonNode? message;
        try { message = JsonNode.Parse(line); }
        catch (JsonException) { return null; }
        if (message?["id"] is not { } id) return null;   // a notification: no response
        var response = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id.DeepClone() };
        JsonObject? result = (string?)message["method"] switch
        {
            "initialize" => new()
            {
                ["protocolVersion"] = message["params"]?["protocolVersion"]?.DeepClone() ?? ProtocolVersion,
                ["capabilities"] = new JsonObject { ["tools"] = new JsonObject() },
                ["serverInfo"] = new JsonObject { ["name"] = "ottavio", ["version"] = "1.0.0" },
            },
            "ping" => [],
            "tools/list" => new() { ["tools"] = Tools() },
            "tools/call" => await CallToolAsync((string?)message["params"]?["name"], message["params"]?["arguments"]),
            _ => null,
        };
        if (result is not null) response["result"] = result;
        else response["error"] = new JsonObject { ["code"] = MethodNotFound, ["message"] = "Method not supported" };
        return response;
    }

    async Task<JsonObject> CallToolAsync(string? name, JsonNode? arguments)
    {
        var request = (string?)arguments?["request"] ?? "";
        var (text, isError) = name switch
        {
            "ottavio_pc" => await StartAsync(Workspace.Pc, request, false),
            "ottavio_notes" => await StartAsync(Workspace.Notes, request, (bool?)arguments?["allowWrites"] ?? false),
            "ottavio_result" => latest is null ? new("Nessuna richiesta in corso.", false) : await WaitAsync(latest),
            "ottavio_stop" => await StopAllAsync(),
            _ => new OttavioClient.Reply("Strumento sconosciuto.", true),
        };
        return new() { ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text }), ["isError"] = isError };
    }

    async Task<OttavioClient.Reply> StartAsync(Workspace workspace, string request, bool allowWrites) =>
        string.IsNullOrWhiteSpace(request) ? new("Richiesta vuota.", true) : await WaitAsync(latest = ask(workspace, request, allowWrites));

    /// <summary>Answers within the timeout, or says the work goes on and its result can be fetched with ottavio_result.</summary>
    async Task<OttavioClient.Reply> WaitAsync(Task<OttavioClient.Reply> work) =>
        await Task.WhenAny(work, Task.Delay(replyTimeout)) == work ? await work : new("Sto ancora lavorando. Chieda l'esito tra poco con ottavio_result.", false);

    async Task<OttavioClient.Reply> StopAllAsync()
    {
        try { await Task.WhenAll(stop(Workspace.Pc), stop(Workspace.Notes)); }
        catch (HttpRequestException) { /* nothing to stop when the server is down */ }
        return new("Fermato.", false);
    }

    static JsonArray Tools()
    {
        const string Request = """{"type":"object","properties":{"request":{"type":"string","description":"The user's request in natural language, preferably in Italian."}},"required":["request"]}""";
        const string RequestWithWrites = """{"type":"object","properties":{"request":{"type":"string"},"allowWrites":{"type":"boolean","description":"true to allow creating or editing notes"}},"required":["request"]}""";
        const string None = """{"type":"object","properties":{}}""";
        return
        [
            Tool("ottavio_pc", "Carries out a natural-language request on the user's Windows PC: programs, web sites, files, system status. Ask the user to confirm before anything destructive or irreversible.", Request),
            Tool("ottavio_notes", "Queries or updates the user's Obsidian notes. Set allowWrites=true only when the user asks to create or change notes.", RequestWithWrites),
            Tool("ottavio_result", "Returns the result of the latest request that was still running.", None),
            Tool("ottavio_stop", "Stops the work in progress at once.", None),
        ];

        static JsonObject Tool(string name, string description, string schema) =>
            new() { ["name"] = name, ["description"] = description, ["inputSchema"] = JsonNode.Parse(schema) };
    }
}
