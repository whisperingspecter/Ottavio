using Ottavio.Note;

namespace Ottavio.Test;

[TestClass]
public sealed class NoteTest
{
    static Mappa Mappa(CartellaDiProva c) => new CostruttoreMappa(new Impostazioni { Note = c.Percorso }).Costruisci();

    [TestMethod]
    public void LIntestazioneNonFinisceNellAnteprimaENelConteggio()
    {
        var t = new TestoNota("---\ntipo: ricetta\ndata: 2026-03-04\n---\n# Pane\nFarina e **acqua**");
        Assert.AreEqual("ricetta", t.Tipo);
        Assert.AreEqual("2026-03-04", t.Data);
        Assert.AreEqual("Pane · Farina e acqua", t.Anteprima);
        Assert.AreEqual(5, t.Parole);
    }

    [TestMethod]
    public void LAnteprimaTogliCodiceCommentiELink()
    {
        var t = new TestoNota("- [ ] Vedi [il forno](forno.md) e [[pane|il pane]]\r\n```\ncodice\n```\n<!-- segreto -->\n---\nfine");
        Assert.AreEqual("Vedi il forno e il pane · fine", t.Anteprima);
    }

    [TestMethod]
    public void LAnteprimaLungaVieneTagliata()
    {
        var t = new TestoNota(new string('a', 1000));
        Assert.AreEqual(320, t.Anteprima.Length);
        Assert.EndsWith("…", t.Anteprima);
    }

    [TestMethod]
    public void LeEtichetteNonSiConfondonoConITitoliNéColCodice()
    {
        CollectionAssert.AreEqual(new[] { "orto", "città/verde" }, new TestoNota("# Titolo\n#orto #città/verde #orto #12\n```\n#no\n```").Etichette.ToArray());
    }

    [TestMethod]
    public void ICollegamentiSiRisolvonoInTuttiIModi()
    {
        using var c = new CartellaDiProva()
            .Scrivi("INDICE.md", "[orto](lavoro/orto/piano%20orto.md) [[ricetta]] [[lavoro/orto/piano orto#maggio|maggio]] [web](https://x.it/a.md)")
            .Scrivi("lavoro/orto/piano orto.md", "[su](../../INDICE.md) [dalla radice](cucina/ricetta.md#dosi) [io](<piano orto.md>)")
            .Scrivi("cucina/ricetta.md", "[fuori](../../../altro.md) [manca](boh.md)");
        var link = Mappa(c).Archi.Where(a => a.Tipo == "link").Select(a => $"{a.Da} > {a.A}").ToList();
        CollectionAssert.AreEquivalent(new[]
        {
            "INDICE.md > lavoro/orto/piano orto.md", "INDICE.md > cucina/ricetta.md",
            "lavoro/orto/piano orto.md > INDICE.md", "lavoro/orto/piano orto.md > cucina/ricetta.md",
        }, link);
    }

    [TestMethod]
    public void CartelleESettoriDiventanoNodi()
    {
        using var c = new CartellaDiProva().Scrivi("INDICE.md", "x").Scrivi("lavoro/orto/DIARIO.md", "x").Scrivi("lavoro/orto/CLAUDE.md", "x").Scrivi("inbox/a.md", "x");
        var mappa = Mappa(c);
        Nodo Nodo(string id) => mappa.Nodi.Single(n => n.Id == id);
        Assert.AreEqual("home", Nodo("INDICE.md").Genere);
        Assert.AreEqual("diario", Nodo("lavoro/orto/DIARIO.md").Genere);
        Assert.AreEqual("CLAUDE · orto", Nodo("lavoro/orto/CLAUDE.md").Titolo);
        Assert.AreEqual("lavoro/orto", Nodo("lavoro/orto/DIARIO.md").Settore);
        Assert.AreEqual("lavoro/orto", Nodo("dir:lavoro/orto").Settore);
        Assert.AreEqual(2, Nodo("dir:lavoro/orto").Livello);
        Assert.Contains(new Arco("dir:lavoro/orto", "dir:lavoro", "struttura"), mappa.Archi);
        Assert.Contains(new Arco("dir:inbox", "INDICE.md", "struttura"), mappa.Archi);
    }

    [TestMethod]
    public void LeCartelleNascosteEIlCodiceRestanoFuori()
    {
        using var c = new CartellaDiProva().Scrivi("a.md", "x").Scrivi(".obsidian/b.md", "x").Scrivi("app/src/c.md", "x").Scrivi("app/node_modules/d.md", "x");
        Assert.AreEqual("a.md", Mappa(c).Nodi.Single().Id);
    }

    [TestMethod]
    public void LaMappaDiProvaESanaESenzaNoteIsolate()
    {
        var mappa = new CostruttoreMappa(new Impostazioni()).Costruisci();
        Assert.HasCount(16, mappa.Nodi.Where(n => n.Genere != "cartella").ToList());
        var ids = mappa.Nodi.Select(n => n.Id).ToHashSet();
        Assert.IsTrue(mappa.Archi.All(a => ids.Contains(a.Da) && ids.Contains(a.A)));
    }

    [TestMethod]
    public void LAppuntoFinisceInInboxSenzaSovrascrivere()
    {
        using var c = new CartellaDiProva();
        var appunti = new Appunti(new Impostazioni { Note = c.Percorso }, new OrologioFermo(new(2026, 5, 1, 9, 7, 0, TimeSpan.Zero)));
        var primo = appunti.Salva("  comprare: semi/di basilico? per il balcone grande ");
        var secondo = appunti.Salva("comprare: semi/di basilico? per il balcone grande");
        Assert.AreEqual("2026-05-01 0907 comprare semi di basilico per il.md", primo);
        Assert.AreEqual("2026-05-01 0907 comprare semi di basilico per il (2).md", secondo);
        Assert.Contains("comprare: semi/di basilico? per il balcone grande\n", File.ReadAllText(Path.Combine(c.Percorso, "inbox", primo)));
    }

    [TestMethod]
    [DataRow("../../fuori")]
    [DataRow("...")]
    [DataRow("???")]
    public void UnAppuntoStranoRestaInInbox(string testo)
    {
        using var c = new CartellaDiProva();
        new Appunti(new Impostazioni { Note = c.Percorso }, TimeProvider.System).Salva(testo);
        Assert.HasCount(1, Directory.GetFiles(Path.Combine(c.Percorso, "inbox"), "*.md"));
        Assert.HasCount(1, Directory.GetFiles(c.Percorso, "*", SearchOption.AllDirectories));
    }
}
