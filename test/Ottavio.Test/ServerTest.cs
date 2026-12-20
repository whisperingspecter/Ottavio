using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Ottavio.Claude;
using Ottavio.Sistema;
using Ottavio.Web;

namespace Ottavio.Test;

/// <summary>Il server vero, acceso su una porta libera, con Claude e le aperture finti.</summary>
[TestClass]
public sealed class ServerTest
{
    readonly CartellaDiProva dati = new();
    readonly CartellaDiProva note = new CartellaDiProva().Scrivi("INDICE.md", "ciao").Scrivi("orto/piano.md", "x");
    readonly ClaudeFinto claude = new();
    readonly List<string> aperti = [];
    WebApplication app = null!;
    HttpClient http = null!;
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Fine => TestContext.CancellationToken;

    [TestInitialize]
    public async Task Accendi()
    {
        var impostazioni = new Impostazioni { Note = note.Percorso, Porta = 0 };
        app = Server.Crea(new Percorsi(dati.Percorso), impostazioni, servizi => servizi
            .AddSingleton<IClaude>(claude)
            .AddSingleton(new Apertura(impostazioni, aperti.Add)));
        await app.StartAsync(Fine);
        http = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
    }

    [TestCleanup]
    public async Task Spegni()
    {
        http.Dispose();
        await app.DisposeAsync();
        dati.Dispose();
        note.Dispose();
    }

    async Task<HttpResponseMessage> Manda(string percorso, object? corpo = null, string? codiceDi = "note", Action<HttpRequestMessage>? modifica = null)
    {
        using var r = new HttpRequestMessage(corpo is null ? HttpMethod.Get : HttpMethod.Post, percorso);
        if (corpo is not null) r.Content = JsonContent.Create(corpo);
        if (codiceDi is not null) r.Headers.Add(Protezione.Intestazione, CodiceAccesso.Leggi(Path.Combine(dati.Percorso, $"codice-{codiceDi}.txt")));
        modifica?.Invoke(r);
        return await http.SendAsync(r, Fine);
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("pc")]
    public async Task SenzaIlCodiceGiustoNonSiEntra(string? codice) =>
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Manda("/api/note/mappa", codiceDi: codice)).StatusCode);

    [TestMethod]
    [DataRow("Origin", "https://sito.esempio")]
    [DataRow("Sec-Fetch-Site", "cross-site")]
    [DataRow("Host", "sito.esempio")]
    public async Task UnSitoEsternoVieneRespinto(string intestazione, string valore)
    {
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Manda("/api/note/mappa", modifica: r => r.Headers.TryAddWithoutValidation(intestazione, valore))).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Manda("/note", modifica: r => r.Headers.TryAddWithoutValidation(intestazione, valore))).StatusCode);
    }

    [TestMethod]
    [DataRow("note")]
    [DataRow("pc")]
    public async Task LePagineHannoIlLoroCodiceETuttiIFile(string pagina)
    {
        var risposta = await Manda("/" + pagina, codiceDi: null);
        var html = await risposta.Content.ReadAsStringAsync(Fine);
        Assert.Contains(CodiceAccesso.Leggi(Path.Combine(dati.Percorso, $"codice-{pagina}.txt"))!, html);
        Assert.Contains("script-src 'self'", risposta.Headers.GetValues("Content-Security-Policy").Single());
        foreach (Match m in Regex.Matches(html, "(?:src|href)=\"(/[^\"]+)\""))
            Assert.AreEqual(HttpStatusCode.OK, (await Manda(m.Groups[1].Value, codiceDi: null)).StatusCode, m.Value);
    }

    [TestMethod]
    [DataRow("/../appsettings.json")]
    [DataRow("/%2e%2e/Ottavio.dll")]
    [DataRow("/Ottavio.dll")]
    public async Task FuoriDallePagineNonSiLeggeNiente(string percorso) =>
        Assert.AreEqual(HttpStatusCode.NotFound, (await Manda(percorso)).StatusCode);

    [TestMethod]
    public async Task LaMappaArrivaConINomiUsatiDallaPagina()
    {
        var testo = await (await Manda("/api/note/mappa")).Content.ReadAsStringAsync(Fine);
        foreach (var campo in new[] { "\"nodi\"", "\"archi\"", "\"titolo\"", "\"settore\"" }) Assert.Contains(campo, testo);
        Assert.Contains("\"genere\":\"home\"", testo);
    }

    [TestMethod]
    public async Task LaRispostaDiClaudeArrivaRigaPerRiga()
    {
        claude.Reazione = (p, _) => { p.Rispondi("""{"type":"uno"}"""); p.Rispondi("""{"type":"result","result":"ok"}"""); };
        var righe = (await (await Manda("/api/note/chiedi", new { testo = "ciao" })).Content.ReadAsStringAsync(Fine)).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.HasCount(2, righe);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await Manda("/api/note/chiedi", new { testo = " " })).StatusCode);
    }

    [TestMethod]
    public async Task SiApreSoloCiòCheÈConsentito()
    {
        object[] si = [new { url = "https://example.org/a" }, new { app = "Calcolatrice" }, new { cartella = "orto" }];
        object[] no = [new { url = "file:///C:/Windows" }, new { url = "javascript:alert(1)" }, new { app = "cmd.exe" }, new { cartella = ".." }, new { cartella = @"C:\Windows" }, new { cartella = "INDICE.md" }, new { }];
        foreach (var richiesta in si) Assert.AreEqual(HttpStatusCode.OK, (await Manda("/api/note/apri", richiesta)).StatusCode, richiesta.ToString());
        foreach (var richiesta in no) Assert.AreEqual(HttpStatusCode.Forbidden, (await Manda("/api/note/apri", richiesta)).StatusCode, richiesta.ToString());
        CollectionAssert.AreEqual(new[] { "https://example.org/a", "calc.exe", Path.Combine(note.Percorso, "orto") }, aperti);
    }

    [TestMethod]
    public async Task LAppuntoSiSalvaDallaPagina()
    {
        Assert.AreEqual(HttpStatusCode.OK, (await Manda("/api/note/appunto", new { testo = "comprare i semi" })).StatusCode);
        Assert.HasCount(1, Directory.GetFiles(Path.Combine(note.Percorso, "inbox")));
    }

    [TestMethod]
    public async Task IlPcSaSeLeNoteSonoDavanti()
    {
        Assert.Contains("\"noteInPrimoPiano\":false", await Sistema());
        await Manda("/api/note/fuoco", new { attivo = true });
        Assert.Contains("\"noteInPrimoPiano\":true", await Sistema());
        async Task<string> Sistema() => await (await Manda("/api/pc/sistema", codiceDi: "pc")).Content.ReadAsStringAsync(Fine);
    }

    [TestMethod]
    public async Task SenzaChiaviNonCiSonoVociDellaRete()
    {
        Assert.AreEqual("[]", await (await Manda("/api/note/voci")).Content.ReadAsStringAsync(Fine));
        Assert.AreEqual(HttpStatusCode.BadGateway, (await Manda("/api/note/voce", new { testo = "ciao" })).StatusCode);
    }
}
