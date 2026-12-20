using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Ottavio.Extension;
using Ottavio.Machine;
using Ottavio.Speech;
using Ottavio.Web;

namespace Ottavio.Tests;

[TestClass]
public sealed class CoreTests
{
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Cancellation => TestContext.CancellationToken;

    // ---- settings and tokens ----

    [TestMethod]
    public void TheSettingsFileIsCreatedOnFirstRun()
    {
        using var folder = new TempFolder();
        var paths = new AppPaths(folder.Path);
        Assert.AreEqual(5320, Settings.Load(paths).Port);
        File.WriteAllText(paths.Settings, "{ \"notesFolder\": \"C:/Test\", // comment\n }");
        Assert.AreEqual(@"C:\Test", Settings.Load(paths).ResolveNotesFolder());
        Assert.AreEqual(5320, Settings.Load(paths).Port);
    }

    [TestMethod]
    public void TokensAreKeptAndRebuiltWhenDamaged()
    {
        using var folder = new TempFolder();
        var paths = new AppPaths(folder.Path);
        var first = new AccessTokens(paths);
        Assert.AreEqual(first[Workspace.Notes], new AccessTokens(paths)[Workspace.Notes]);
        Assert.AreNotEqual(first[Workspace.Notes], first[Workspace.Pc]);
        Assert.IsFalse(first.IsValid(Workspace.Notes, first[Workspace.Pc]));
        File.WriteAllText(paths.Token(Workspace.Notes), "short");
        Assert.AreEqual(64, new AccessTokens(paths)[Workspace.Notes].Length);
    }

    [TestMethod]
    public void ThePcStatusHasPlausibleValues()
    {
        var status = new SystemMonitor().Read();
        Assert.IsInRange(0, 100, status.Cpu);
        Assert.IsInRange(1, 100, status.Ram);
        Assert.IsGreaterThan(0, status.RamGB);
        Assert.IsNotEmpty(status.Disks);
        Assert.StartsWith("Windows", status.Windows);
    }

    // ---- voices ----

    sealed class FakeNetwork(Func<HttpRequestMessage, string, HttpStatusCode> respond) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation) =>
            new(respond(request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellation))) { Content = new ByteArrayContent([1, 2]) };
    }

    static SpeechKeys Keys(TempFolder folder, string json) => new(new AppPaths(folder.Write("voices.json", json).Path), NullLogger<SpeechKeys>.Instance);

    [TestMethod]
    public void ForeignWordsBecomeValidSsml()
    {
        var ssml = ForeignWords.ToSsml("<b> & {en|rock & roll} {xx|boh", "v", switchLanguages: true);
        Assert.Contains("&lt;b&gt; &amp; <lang xml:lang=\"en-GB\">rock &amp; roll</lang> ", ssml);
        System.Xml.Linq.XDocument.Parse(ssml);
        Assert.AreEqual("il feedback utile", ForeignWords.Strip("il {en|feedback} utile"));
    }

    [TestMethod]
    public async Task AzureRetriesWithoutSwitchingLanguages()
    {
        using var folder = new TempFolder();
        var attempts = new List<string>();
        using var http = new HttpClient(new FakeNetwork((_, body) =>
        {
            attempts.Add(body);
            return body.Contains("<lang", StringComparison.Ordinal) ? HttpStatusCode.BadRequest : HttpStatusCode.OK;
        }));
        var speech = new AzureSpeech(http, Keys(folder, """{ "azure": { "key": "test", "region": "westeurope" } }"""), NullLogger<AzureSpeech>.Instance);
        Assert.IsNotNull(await speech.SynthesizeAsync("un {en|test}", "azure:it-IT-DiegoNeural", Cancellation));
        Assert.HasCount(2, attempts);
        Assert.Contains("\"it-IT-DiegoNeural\"", attempts[1]);
    }

    [TestMethod]
    public void AStrangeRegionNeverBecomesAnAddress()
    {
        using var folder = new TempFolder();
        Assert.IsNull(Keys(folder, """{ "azure": { "key": "test", "region": "example.com/" } }""").Azure);
    }

    [TestMethod]
    public async Task ElevenLabsBacksOffWhenTheQuotaRunsOut()
    {
        using var folder = new TempFolder();
        var calls = 0;
        var clock = new FakeClock(DateTimeOffset.UnixEpoch);
        using var http = new HttpClient(new FakeNetwork((_, _) => { calls++; return HttpStatusCode.TooManyRequests; }));
        var speech = new ElevenLabsSpeech(http, Keys(folder, """{ "elevenLabs": { "key": "test" } }"""), clock, NullLogger<ElevenLabsSpeech>.Instance);
        for (var i = 0; i < 3; i++) Assert.IsNull(await speech.SynthesizeAsync("ciao", "el:abc", Cancellation));
        Assert.AreEqual(1, calls);
        clock.Advance(TimeSpan.FromMinutes(31));
        await speech.SynthesizeAsync("ciao", "el:abc", Cancellation);
        Assert.AreEqual(2, calls);
    }

    // ---- extension for the Claude app ----

    static async Task<List<JsonElement>> CallMcpAsync(McpServer server, params string[] lines)
    {
        var output = new StringWriter();
        await server.ServeAsync(new StringReader(string.Join('\n', lines)), output);
        return [.. output.ToString().Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(r => JsonDocument.Parse(r).RootElement).OrderBy(r => r.GetProperty("id").GetInt32())];
    }

    static string ResultText(JsonElement response) => response.GetProperty("result").GetProperty("content")[0].GetProperty("text").GetString()!;

    [TestMethod]
    public async Task TheExtensionListsAndCallsItsTools()
    {
        var requests = new List<(Workspace, string, bool)>();
        var server = new McpServer((workspace, text, allowWrites) =>
        {
            requests.Add((workspace, text, allowWrites));
            return Task.FromResult(new OttavioClient.Reply("ecco", false));
        }, _ => Task.CompletedTask, TimeSpan.FromSeconds(5));
        var responses = await CallMcpAsync(server,
            """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}""",
            """{"jsonrpc":"2.0","method":"notifications/initialized"}""",
            """{"jsonrpc":"2.0","id":2,"method":"tools/list"}""",
            """{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"ottavio_notes","arguments":{"request":"leggi","allowWrites":true}}}""",
            """{"jsonrpc":"2.0","id":4,"method":"nope"}""", "not json");
        Assert.HasCount(4, responses);
        Assert.AreEqual(4, responses[1].GetProperty("result").GetProperty("tools").GetArrayLength());
        Assert.AreEqual("ecco", ResultText(responses[2]));
        Assert.AreEqual((Workspace.Notes, "leggi", true), requests.Single());
        Assert.AreEqual(-32601, responses[3].GetProperty("error").GetProperty("code").GetInt32());
    }

    [TestMethod]
    public async Task ALongJobKeepsRunningInTheBackground()
    {
        var job = new TaskCompletionSource<OttavioClient.Reply>();
        var server = new McpServer((_, _, _) => job.Task, _ => Task.CompletedTask, TimeSpan.FromMilliseconds(30));
        const string FetchResult = """{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ottavio_result"}}""";
        var first = await CallMcpAsync(server, """{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ottavio_pc","arguments":{"request":"ordina"}}}""");
        Assert.Contains("ottavio_result", ResultText(first[0]));
        job.SetResult(new("finito", false));
        Assert.AreEqual("finito", ResultText((await CallMcpAsync(server, FetchResult))[0]));
    }
}
