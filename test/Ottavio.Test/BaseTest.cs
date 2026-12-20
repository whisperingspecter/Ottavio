using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Ottavio.Estensione;
using Ottavio.Sistema;
using Ottavio.Voce;
using Ottavio.Web;

namespace Ottavio.Test;

[TestClass]
public sealed class BaseTest
{
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Fine => TestContext.CancellationToken;

    // ---- impostazioni e codici ----

    [TestMethod]
    public void LaPrimaVoltaSiCreaIlFileDelleImpostazioni()
    {
        using var c = new CartellaDiProva();
        var percorsi = new Percorsi(c.Percorso);
        Assert.AreEqual(5320, Impostazioni.Carica(percorsi).Porta);
        File.WriteAllText(percorsi.Impostazioni, "{ \"note\": \"C:/Prova\", // commento\n }");
        Assert.AreEqual(@"C:\Prova", Impostazioni.Carica(percorsi).CartellaNote());
        Assert.AreEqual(5320, Impostazioni.Carica(percorsi).Porta);
    }

    [TestMethod]
    public void IlCodiceRestaLoStessoESiRifàSeRovinato()
    {
        using var c = new CartellaDiProva();
        var percorsi = new Percorsi(c.Percorso);
        var primo = new CodiceAccesso(percorsi);
        Assert.AreEqual(primo[Ambito.Note], new CodiceAccesso(percorsi)[Ambito.Note]);
        Assert.AreNotEqual(primo[Ambito.Note], primo[Ambito.Pc]);
        Assert.IsFalse(primo.Giusto(Ambito.Note, primo[Ambito.Pc]));
        File.WriteAllText(percorsi.Codice(Ambito.Note), "corto");
        Assert.AreEqual(64, new CodiceAccesso(percorsi)[Ambito.Note].Length);
    }

    [TestMethod]
    public void LoStatoDelPcHaValoriPossibili()
    {
        var s = new InfoSistema().Leggi();
        Assert.IsInRange(0, 100, s.Cpu);
        Assert.IsInRange(1, 100, s.Ram);
        Assert.IsGreaterThan(0, s.RamGB);
        Assert.IsNotEmpty(s.Dischi);
        Assert.StartsWith("Windows", s.Windows);
    }

    // ---- voci ----

    sealed class ReteFinta(Func<HttpRequestMessage, string, HttpStatusCode> esito) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken fine) =>
            new(esito(r, r.Content is null ? "" : await r.Content.ReadAsStringAsync(fine))) { Content = new ByteArrayContent([1, 2]) };
    }

    static ChiaviVoce Chiavi(CartellaDiProva c, string json) => new(new Percorsi(c.Scrivi("voci.json", json).Percorso), NullLogger<ChiaviVoce>.Instance);

    [TestMethod]
    public void LeParoleStraniereDiventanoSsmlSenzaRomperlo()
    {
        var ssml = ParoleStraniere.InSsml("<b> & {en|rock & roll} {xx|boh", "v", conLingue: true);
        Assert.Contains("&lt;b&gt; &amp; <lang xml:lang=\"en-GB\">rock &amp; roll</lang> ", ssml);
        System.Xml.Linq.XDocument.Parse(ssml);
        Assert.AreEqual("il feedback utile", ParoleStraniere.Togli("il {en|feedback} utile"));
    }

    [TestMethod]
    public async Task AzureRiprovaSenzaCambioDiLingua()
    {
        using var c = new CartellaDiProva();
        var tentativi = new List<string>();
        using var http = new HttpClient(new ReteFinta((_, corpo) => { tentativi.Add(corpo); return corpo.Contains("<lang") ? HttpStatusCode.BadRequest : HttpStatusCode.OK; }));
        var voce = new VoceAzure(http, Chiavi(c, """{ "azure": { "chiave": "prova", "regione": "westeurope" } }"""), NullLogger<VoceAzure>.Instance);
        Assert.IsNotNull(await voce.LeggiAsync("un {en|test}", "azure:it-IT-DiegoNeural", Fine));
        Assert.HasCount(2, tentativi);
        Assert.Contains("\"it-IT-DiegoNeural\"", tentativi[1]);
    }

    [TestMethod]
    public void UnaRegioneStranaNonDiventaUnIndirizzo()
    {
        using var c = new CartellaDiProva();
        Assert.IsNull(Chiavi(c, """{ "azure": { "chiave": "prova", "regione": "sito.esempio/" } }""").Azure);
    }

    [TestMethod]
    public async Task FinitiICaratteriElevenLabsSiMetteInPausa()
    {
        using var c = new CartellaDiProva();
        var chiamate = 0;
        var orologio = new OrologioFermo(DateTimeOffset.UnixEpoch);
        using var http = new HttpClient(new ReteFinta((_, _) => { chiamate++; return HttpStatusCode.TooManyRequests; }));
        var voce = new VoceElevenLabs(http, Chiavi(c, """{ "elevenLabs": { "chiave": "prova" } }"""), orologio, NullLogger<VoceElevenLabs>.Instance);
        for (var i = 0; i < 3; i++) Assert.IsNull(await voce.LeggiAsync("ciao", "el:abc", Fine));
        Assert.AreEqual(1, chiamate);
        orologio.Avanza(TimeSpan.FromMinutes(31));
        await voce.LeggiAsync("ciao", "el:abc", Fine);
        Assert.AreEqual(2, chiamate);
    }

    // ---- estensione per l'app Claude ----

    static async Task<List<JsonElement>> Mcp(ServerMcp server, params string[] righe)
    {
        var uscita = new StringWriter();
        await server.AscoltaAsync(new StringReader(string.Join('\n', righe)), uscita);
        return [.. uscita.ToString().Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(r => JsonDocument.Parse(r).RootElement).OrderBy(r => r.GetProperty("id").GetInt32())];
    }

    static string Testo(JsonElement r) => r.GetProperty("result").GetProperty("content")[0].GetProperty("text").GetString()!;

    [TestMethod]
    public async Task LEstensioneElencaEChiamaGliStrumenti()
    {
        var chieste = new List<(Ambito, string, bool)>();
        var server = new ServerMcp((a, t, s) => { chieste.Add((a, t, s)); return Task.FromResult(new ClienteOttavio.Risposta("ecco", false)); }, _ => Task.CompletedTask, TimeSpan.FromSeconds(5));
        var risposte = await Mcp(server,
            """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}""",
            """{"jsonrpc":"2.0","method":"notifications/initialized"}""",
            """{"jsonrpc":"2.0","id":2,"method":"tools/list"}""",
            """{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"ottavio_note","arguments":{"richiesta":"leggi","modifica":true}}}""",
            """{"jsonrpc":"2.0","id":4,"method":"boh"}""", "non è json");
        Assert.HasCount(4, risposte);
        Assert.AreEqual(4, risposte[1].GetProperty("result").GetProperty("tools").GetArrayLength());
        Assert.AreEqual("ecco", Testo(risposte[2]));
        Assert.AreEqual((Ambito.Note, "leggi", true), chieste.Single());
        Assert.AreEqual(-32601, risposte[3].GetProperty("error").GetProperty("code").GetInt32());
    }

    [TestMethod]
    public async Task UnLavoroLungoContinuaInSottofondo()
    {
        var lavoro = new TaskCompletionSource<ClienteOttavio.Risposta>();
        var server = new ServerMcp((_, _, _) => lavoro.Task, _ => Task.CompletedTask, TimeSpan.FromMilliseconds(30));
        const string Esito = """{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ottavio_esito"}}""";
        var prima = await Mcp(server, """{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ottavio_pc","arguments":{"richiesta":"ordina"}}}""");
        Assert.Contains("ottavio_esito", Testo(prima[0]));
        lavoro.SetResult(new("finito", false));
        Assert.AreEqual("finito", Testo((await Mcp(server, Esito))[0]));
    }
}
