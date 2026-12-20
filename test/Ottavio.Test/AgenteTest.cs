using Microsoft.Extensions.Logging.Abstractions;
using Ottavio.Claude;

namespace Ottavio.Test;

[TestClass]
public sealed class AgenteTest
{
    readonly ClaudeFinto claude = new();
    readonly OrologioFermo orologio = new(new(2026, 5, 1, 9, 0, 0, TimeSpan.Zero));
    readonly Impostazioni impostazioni = new() { Note = Path.GetTempPath() };
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Fine => TestContext.CancellationToken;

    Agente Agente(Ambito ambito = Ambito.Note) => new(new Mestiere(ambito, impostazioni), claude, orologio, NullLogger<Agente>.Instance);

    async Task<List<string>> Chiedi(Agente agente, Domanda domanda)
    {
        var righe = new List<string>();
        await agente.ChiediAsync(domanda, r => { righe.Add(r); return Task.CompletedTask; }, Fine);
        return righe;
    }

    static string Dopo(ClaudeFinto.Processo p, string argomento) => p.Argomenti[p.Argomenti.ToList().IndexOf(argomento) + 1];

    [TestMethod]
    public async Task IlProcessoRestaAccesoTraDueDomande()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno"));
        var righe = await Chiedi(agente, new("due"));
        Assert.Contains("fatto", righe.Single());
        Assert.HasCount(1, claude.Accesi);
    }

    [TestMethod]
    public async Task CambiandoModelloSiRiaccendeERiprendeLaConversazione()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno"));
        await Chiedi(agente, new("due", "opus"));
        Assert.HasCount(2, claude.Accesi);
        Assert.AreEqual("opus", Dopo(claude.Accesi[1], "--model"));
        Assert.AreEqual("s1", Dopo(claude.Accesi[1], "--resume"));
        Assert.IsFalse(claude.Accesi[0].Attiva);
    }

    [TestMethod]
    public async Task UnModelloSconosciutoNonArrivaAllaRigaDiComando()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno", "sonnet --pericolo"));
        Assert.AreEqual("sonnet", Dopo(claude.Accesi[0], "--model"));
    }

    [TestMethod]
    public async Task LeNoteInSolaLetturaNonHannoStrumentiPerScrivereNéComandi()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno"));
        var p = claude.Accesi.Single();
        Assert.AreEqual("Read,Glob,Grep,WebSearch,WebFetch", Dopo(p, "--tools"));
        Assert.AreEqual("dontAsk", Dopo(p, "--permission-mode"));
        Assert.Contains("--restricted", p.Argomenti);
    }

    [TestMethod]
    public async Task ConIlPermessoDiModificaArrivanoSoloEditEWrite()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno", Scrittura: true));
        Assert.AreEqual("Read,Glob,Grep,WebSearch,WebFetch,Edit,Write", Dopo(claude.Accesi.Single(), "--tools"));
    }

    [TestMethod]
    public async Task UnaDomandaNuovaInterrompeQuellaInCorso()
    {
        var arrivata = new TaskCompletionSource();
        var interrotta = false;
        claude.Reazione = (p, m) =>
        {
            if (m.Contains("prima")) arrivata.SetResult();   // non risponde finché non la si interrompe
            else if (m.Contains("interrupt")) { interrotta = true; p.Rispondi("""{"type":"result","result":"a metà"}"""); }
            else p.Rispondi("""{"type":"result","result":"seconda risposta"}""");
        };
        using var agente = Agente();
        var prima = Chiedi(agente, new("prima"));
        await arrivata.Task.WaitAsync(Fine);
        var seconda = await Chiedi(agente, new("nuova"));
        Assert.Contains("seconda risposta", seconda.Single());   // niente resti della prima
        Assert.Contains("interrotto", (await prima).Single());
        Assert.IsTrue(interrotta);
        Assert.HasCount(1, claude.Accesi);
    }

    [TestMethod]
    public async Task SeClaudeMuoreLaDomandaDopoRiparteDaCapo()
    {
        claude.Reazione = (p, _) => p.Muori();
        using var agente = Agente();
        Assert.Contains("is_error\":true", (await Chiedi(agente, new("uno"))).Single());
        claude.Reazione = new ClaudeFinto().Reazione;
        Assert.Contains("fatto", (await Chiedi(agente, new("due"))).Single());
        Assert.DoesNotContain("--resume", claude.Accesi[1].Argomenti);
    }

    [TestMethod]
    public async Task SenzaAccessoClaudeNonSiAccende()
    {
        claude.Stato = new(true, false);
        using var agente = Agente();
        Assert.Contains("Not logged in", (await Chiedi(agente, new("uno"))).Single());
        await agente.PreparaAsync();
        Assert.IsEmpty(claude.Accesi);
    }

    [TestMethod]
    public async Task UnaConversazioneNuovaNonRiprendeLaVecchia()
    {
        using var agente = Agente();
        await Chiedi(agente, new("uno"));
        await agente.NuovaConversazioneAsync();
        Assert.DoesNotContain("--resume", claude.Accesi.Last().Argomenti);
        Assert.IsTrue(agente.Pronto);
    }

    [TestMethod]
    public async Task SenzaPagineAperteClaudeSiSpegne()
    {
        using var agente = Agente();
        agente.Visita();
        await agente.PreparaAsync();
        orologio.Avanza(TimeSpan.FromMinutes(19));
        agente.RiposaSeInattivo();
        Assert.IsTrue(agente.Pronto);
        orologio.Avanza(TimeSpan.FromMinutes(2));
        agente.RiposaSeInattivo();
        Assert.IsFalse(agente.Pronto);
    }

    [TestMethod]
    public void LeIstruzioniSonoCompletePerOgniMestiere()
    {
        Assert.Contains("calcolatrice", Dopo(Prova(Ambito.Note), "--append-system-prompt"));
        Assert.Contains("chiedi conferma", Dopo(Prova(Ambito.Pc), "--append-system-prompt"));

        ClaudeFinto.Processo Prova(Ambito a) => (ClaudeFinto.Processo)claude.Avvia("", new Mestiere(a, impostazioni).Argomenti("sonnet", false, null));
    }
}
