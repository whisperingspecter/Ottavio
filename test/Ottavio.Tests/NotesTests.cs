using Ottavio.Notes;

namespace Ottavio.Tests;

[TestClass]
public sealed class NotesTests
{
    static NoteMap BuildMap(TempFolder vault) => new MapBuilder(new Settings { NotesFolder = vault.Path }).Build();

    [TestMethod]
    public void FrontMatterStaysOutOfPreviewAndWordCount()
    {
        var note = new NoteText("---\ntipo: ricetta\ndata: 2026-03-04\n---\n# Pane\nFarina e **acqua**");
        Assert.AreEqual("ricetta", note.Type);
        Assert.AreEqual("2026-03-04", note.Date);
        Assert.AreEqual("Pane · Farina e acqua", note.Preview);
        Assert.AreEqual(5, note.Words);
    }

    [TestMethod]
    public void EnglishFrontMatterKeysWorkToo()
    {
        var note = new NoteText("---\ntype: recipe\ncreated: 2026-03-04T10:00\n---\nBread");
        Assert.AreEqual("recipe", note.Type);
        Assert.AreEqual("2026-03-04", note.Date);
    }

    [TestMethod]
    public void PreviewDropsCodeCommentsAndLinks()
    {
        var note = new NoteText("- [ ] Vedi [il forno](forno.md) e [[pane|il pane]]\r\n```\ncodice\n```\n<!-- segreto -->\n---\nfine");
        Assert.AreEqual("Vedi il forno e il pane · fine", note.Preview);
    }

    [TestMethod]
    public void LongPreviewsAreCut()
    {
        var note = new NoteText(new string('a', 1000));
        Assert.AreEqual(320, note.Preview.Length);
        Assert.EndsWith("…", note.Preview);
    }

    [TestMethod]
    public void TagsAreNotConfusedWithHeadingsOrCode()
    {
        CollectionAssert.AreEqual(new[] { "orto", "città/verde" }, new NoteText("# Titolo\n#orto #città/verde #orto #12\n```\n#no\n```").Tags.ToArray());
    }

    [TestMethod]
    public void LinksResolveInEveryForm()
    {
        using var vault = new TempFolder()
            .Write("INDICE.md", "[orto](lavoro/orto/piano%20orto.md) [[ricetta]] [[lavoro/orto/piano orto#maggio|maggio]] [web](https://x.it/a.md)")
            .Write("lavoro/orto/piano orto.md", "[su](../../INDICE.md) [dalla radice](cucina/ricetta.md#dosi) [io](<piano orto.md>)")
            .Write("cucina/ricetta.md", "[fuori](../../../altro.md) [manca](boh.md)");
        var links = BuildMap(vault).Edges.Where(e => e.Kind == EdgeKinds.Link).Select(e => $"{e.From} > {e.To}").ToList();
        CollectionAssert.AreEquivalent(new[]
        {
            "INDICE.md > lavoro/orto/piano orto.md", "INDICE.md > cucina/ricetta.md",
            "lavoro/orto/piano orto.md > INDICE.md", "lavoro/orto/piano orto.md > cucina/ricetta.md",
        }, links);
    }

    [TestMethod]
    public void FoldersAndSectorsBecomeNodes()
    {
        using var vault = new TempFolder().Write("INDICE.md", "x").Write("lavoro/orto/DIARIO.md", "x").Write("lavoro/orto/CLAUDE.md", "x").Write("inbox/a.md", "x");
        var map = BuildMap(vault);
        Node NodeById(string id) => map.Nodes.Single(n => n.Id == id);
        Assert.AreEqual(NodeKinds.Home, NodeById("INDICE.md").Kind);
        Assert.AreEqual(NodeKinds.Journal, NodeById("lavoro/orto/DIARIO.md").Kind);
        Assert.AreEqual("CLAUDE · orto", NodeById("lavoro/orto/CLAUDE.md").Title);
        Assert.AreEqual("lavoro/orto", NodeById("lavoro/orto/DIARIO.md").Sector);
        Assert.AreEqual("lavoro/orto", NodeById("dir:lavoro/orto").Sector);
        Assert.AreEqual(2, NodeById("dir:lavoro/orto").Depth);
        Assert.Contains(new Edge("dir:lavoro/orto", "dir:lavoro", EdgeKinds.Structure), map.Edges);
        Assert.Contains(new Edge("dir:inbox", "INDICE.md", EdgeKinds.Structure), map.Edges);
    }

    [TestMethod]
    public void HiddenFoldersAndCodeStayOut()
    {
        using var vault = new TempFolder().Write("a.md", "x").Write(".obsidian/b.md", "x").Write("app/src/c.md", "x").Write("app/node_modules/d.md", "x");
        Assert.AreEqual("a.md", BuildMap(vault).Nodes.Single().Id);
    }

    [TestMethod]
    public void TheDemoVaultIsSoundWithNoBrokenEdges()
    {
        var map = new MapBuilder(new Settings()).Build();
        Assert.HasCount(16, map.Nodes.Where(n => n.Kind != NodeKinds.Folder).ToList());
        var ids = map.Nodes.Select(n => n.Id).ToHashSet();
        Assert.IsTrue(map.Edges.All(e => ids.Contains(e.From) && ids.Contains(e.To)));
    }

    [TestMethod]
    public void DictatedNotesGoToInboxWithoutOverwriting()
    {
        using var vault = new TempFolder();
        var inbox = new Inbox(new Settings { NotesFolder = vault.Path }, new FakeClock(new(2026, 5, 1, 9, 7, 0, TimeSpan.Zero)));
        var first = inbox.Save("  comprare: semi/di basilico? per il balcone grande ");
        var second = inbox.Save("comprare: semi/di basilico? per il balcone grande");
        Assert.AreEqual("2026-05-01 0907 comprare semi di basilico per il.md", first);
        Assert.AreEqual("2026-05-01 0907 comprare semi di basilico per il (2).md", second);
        Assert.Contains("comprare: semi/di basilico? per il balcone grande\n", File.ReadAllText(Path.Combine(vault.Path, "inbox", first)));
    }

    [TestMethod]
    [DataRow("../../fuori")]
    [DataRow("...")]
    [DataRow("???")]
    public void AStrangeNoteStaysInInbox(string text)
    {
        using var vault = new TempFolder();
        new Inbox(new Settings { NotesFolder = vault.Path }, TimeProvider.System).Save(text);
        Assert.HasCount(1, Directory.GetFiles(Path.Combine(vault.Path, "inbox"), "*.md"));
        Assert.HasCount(1, Directory.GetFiles(vault.Path, "*", SearchOption.AllDirectories));
    }
}
