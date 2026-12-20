using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Ottavio.Claude;
using Ottavio.Machine;
using Ottavio.Web;

namespace Ottavio.Tests;

/// <summary>The real server, on a free port, with a fake Claude and a fake program launcher.</summary>
[TestClass]
public sealed class ServerTests
{
    readonly TempFolder data = new();
    readonly TempFolder vault = new TempFolder().Write("INDICE.md", "ciao").Write("orto/piano.md", "x");
    readonly FakeClaude claude = new();
    readonly List<string> opened = [];
    WebApplication app = null!;
    HttpClient http = null!;
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Cancellation => TestContext.CancellationToken;

    [TestInitialize]
    public async Task StartServer()
    {
        var settings = new Settings { NotesFolder = vault.Path, Port = 0 };
        app = WebServer.Create(new AppPaths(data.Path), settings, services => services
            .AddSingleton<IClaude>(claude)
            .AddSingleton(new Launcher(settings, opened.Add)));
        await app.StartAsync(Cancellation);
        http = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
    }

    [TestCleanup]
    public async Task StopServer()
    {
        http.Dispose();
        await app.DisposeAsync();
        data.Dispose();
        vault.Dispose();
    }

    string? Token(string workspace) => AccessTokens.ReadFile(Path.Combine(data.Path, $"token-{workspace}.txt"));

    async Task<HttpResponseMessage> SendAsync(string path, object? body = null, string? tokenOf = "notes", Action<HttpRequestMessage>? tweak = null)
    {
        using var request = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post, path);
        if (body is not null) request.Content = JsonContent.Create(body);
        if (tokenOf is not null) request.Headers.Add(RequestGuard.TokenHeader, Token(tokenOf));
        tweak?.Invoke(request);
        return await http.SendAsync(request, Cancellation);
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("pc")]
    public async Task WithoutTheRightTokenAccessIsDenied(string? tokenOf) =>
        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync("/api/notes/map", tokenOf: tokenOf)).StatusCode);

    [TestMethod]
    [DataRow("Origin", "https://example.com")]
    [DataRow("Sec-Fetch-Site", "cross-site")]
    [DataRow("Host", "example.com")]
    public async Task OutsideSitesAreRejected(string header, string value)
    {
        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync("/api/notes/map", tweak: r => r.Headers.TryAddWithoutValidation(header, value))).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync("/notes", tweak: r => r.Headers.TryAddWithoutValidation(header, value))).StatusCode);
    }

    [TestMethod]
    [DataRow("notes")]
    [DataRow("pc")]
    public async Task PagesCarryTheirTokenAndAllTheirFiles(string page)
    {
        var response = await SendAsync("/" + page, tokenOf: null);
        var html = await response.Content.ReadAsStringAsync(Cancellation);
        Assert.Contains(Token(page)!, html);
        Assert.Contains("script-src 'self'", response.Headers.GetValues("Content-Security-Policy").Single());
        foreach (Match m in Regex.Matches(html, "(?:src|href)=\"(/[^\"]+)\""))
            Assert.AreEqual(HttpStatusCode.OK, (await SendAsync(m.Groups[1].Value, tokenOf: null)).StatusCode, m.Value);
    }

    [TestMethod]
    [DataRow("/../appsettings.json")]
    [DataRow("/%2e%2e/Ottavio.dll")]
    [DataRow("/Ottavio.dll")]
    public async Task NothingOutsideThePagesCanBeRead(string path) =>
        Assert.AreEqual(HttpStatusCode.NotFound, (await SendAsync(path)).StatusCode);

    [TestMethod]
    public async Task TheMapUsesTheFieldNamesThePageExpects()
    {
        var json = await (await SendAsync("/api/notes/map")).Content.ReadAsStringAsync(Cancellation);
        foreach (var field in new[] { "\"nodes\"", "\"edges\"", "\"title\"", "\"sector\"", "\"generatedAt\"" }) Assert.Contains(field, json);
        Assert.Contains("\"kind\":\"home\"", json);
    }

    [TestMethod]
    public async Task ClaudesAnswerIsStreamedLineByLine()
    {
        claude.OnMessage = (session, _) => { session.Reply("""{"type":"one"}"""); session.Reply("""{"type":"result","result":"ok"}"""); };
        var lines = (await (await SendAsync("/api/notes/ask", new { text = "ciao" })).Content.ReadAsStringAsync(Cancellation)).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.HasCount(2, lines);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await SendAsync("/api/notes/ask", new { text = " " })).StatusCode);
    }

    [TestMethod]
    public async Task OnlyAllowedThingsCanBeOpened()
    {
        object[] allowed = [new { url = "https://example.org/a" }, new { app = "Calcolatrice" }, new { folder = "orto" }];
        object[] refused = [new { url = "file:///C:/Windows" }, new { url = "javascript:alert(1)" }, new { app = "cmd.exe" }, new { folder = ".." }, new { folder = @"C:\Windows" }, new { folder = "INDICE.md" }, new { }];
        foreach (var request in allowed) Assert.AreEqual(HttpStatusCode.OK, (await SendAsync("/api/notes/open", request)).StatusCode, request.ToString());
        foreach (var request in refused) Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync("/api/notes/open", request)).StatusCode, request.ToString());
        CollectionAssert.AreEqual(new[] { "https://example.org/a", "calc.exe", Path.Combine(vault.Path, "orto") }, opened);
    }

    [TestMethod]
    public async Task ThePageCanSaveADictatedNote()
    {
        Assert.AreEqual(HttpStatusCode.OK, (await SendAsync("/api/notes/inbox", new { text = "comprare i semi" })).StatusCode);
        Assert.HasCount(1, Directory.GetFiles(Path.Combine(vault.Path, "inbox")));
    }

    [TestMethod]
    public async Task ThePcPageKnowsWhenTheNotesAreInFront()
    {
        Assert.Contains("\"notesInFront\":false", await ReadSystemAsync());
        await SendAsync("/api/notes/focus", new { active = true });
        Assert.Contains("\"notesInFront\":true", await ReadSystemAsync());
        async Task<string> ReadSystemAsync() => await (await SendAsync("/api/pc/system", tokenOf: "pc")).Content.ReadAsStringAsync(Cancellation);
    }

    [TestMethod]
    public async Task WithoutKeysThereAreNoCloudVoices()
    {
        Assert.AreEqual("[]", await (await SendAsync("/api/notes/voices")).Content.ReadAsStringAsync(Cancellation));
        Assert.AreEqual(HttpStatusCode.BadGateway, (await SendAsync("/api/notes/speak", new { text = "ciao" })).StatusCode);
    }
}
