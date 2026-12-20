using System.Text.Json;
using Jint;
using Ottavio.Notes;

namespace Ottavio.Tests;

/// <summary>The pages' JavaScript logic, run by an interpreter inside the tests.</summary>
[TestClass]
public sealed class PageScriptTests
{
    readonly Engine engine = new(options => options.EnableModules(Path.Combine(AppContext.BaseDirectory, "wwwroot", "js")));

    /// <summary>Evaluates an expression against a module's exports and returns the result as JSON.</summary>
    string Evaluate(string module, string expression)
    {
        engine.Modules.Add("probe", $"import * as m from './{module}.js'; export const result = JSON.stringify({expression});");
        return engine.Modules.Import("probe").Get("result").AsString();
    }

    static string Js(string text) => JsonSerializer.Serialize(text);

    [TestMethod]
    [DataRow("Il 2026-03-04 ho letto 3 GB al 50%", "Il 4 marzo 2026 ho letto 3 giga al 50 per cento")]
    [DataRow(@"Aperto C:\Utenti\note.txt, ecco", "Aperto note.txt, ecco")]
    [DataRow("**Vedi** [qui](https://a.it) https://b.it 🎩", "Vedi qui il link")]
    public void WrittenTextBecomesSpeech(string written, string spoken) =>
        Assert.AreEqual(spoken, JsonSerializer.Deserialize<string>(Evaluate("shared/text", $"m.forSpeech({Js(written)})")));

    [TestMethod]
    public void LongSentencesAreSplitWithoutLosingWords()
    {
        var text = string.Join(' ', Enumerable.Repeat("parola dopo parola, sempre avanti", 30));
        var chunks = JsonSerializer.Deserialize<string[]>(Evaluate("shared/text", $"m.sentences({Js(text)})"))!;
        Assert.IsTrue(chunks.All(c => c.Length <= 260));
        Assert.AreEqual(text.Replace(" ", "", StringComparison.Ordinal), string.Concat(chunks).Replace(" ", "", StringComparison.Ordinal));
    }

    [TestMethod]
    [DataRow("Ottavio, apri la Home", true, null, "apri la Home")]
    [DataRow("ehi ottavio che ore sono?", true, null, "che ore sono?")]
    [DataRow("Ottavio PC apri YouTube", true, "pc", "apri YouTube")]
    [DataRow("Ottavio delle note, riepilogo", true, "notes", "riepilogo")]
    [DataRow("Ottavio", true, null, "")]
    [DataRow("L'ottavo posto", false, null, "L'ottavo posto")]
    public void KnowsWhenItIsCalledAndByWhichPage(string phrase, bool called, string? target, string rest)
    {
        using var json = JsonDocument.Parse(Evaluate("shared/wake-word", $"m.parseWakeWord({Js(phrase)})"));
        Assert.AreEqual(called, json.RootElement.GetProperty("called").GetBoolean());
        Assert.AreEqual(target, json.RootElement.GetProperty("target").GetString());
        Assert.AreEqual(rest, json.RootElement.GetProperty("rest").GetString());
    }

    [TestMethod]
    public void RecognisesItsOwnVoiceFromTheSpeakers()
    {
        Assert.AreEqual("true", Evaluate("shared/wake-word", "m.isEcho('ho trovato tre note', 'Signore, ho trovato tre note sul pane.')"));
    }

    [TestMethod]
    public void TheAnswerIsRebuiltIntoWholeSentences()
    {
        const string Probe = """
            (() => { const b = new m.SentenceBuffer();
              return ['Ecco. Guardi', ' {en|machine. ', 'learning} qui. Poi ', '[[OTTAVIO:open-url|https://a.it/b. ', 'c]] fine'].map(p => b.push(p)).concat(b.flush()); })()
            """;
        var chunks = JsonSerializer.Deserialize<string[]>(Evaluate("shared/sentence-buffer", Probe))!;
        CollectionAssert.AreEqual(new[] { "Ecco.", "", " Guardi {en|machine. learning} qui.", "", "", " Poi [[OTTAVIO:open-url|https://a.it/b. c]] fine" }, chunks, string.Join("|", chunks));
    }

    [TestMethod]
    public void PageCommandsAreNotReadAloud()
    {
        Assert.AreEqual("""{"text":"Ecco.","commands":[{"name":"show","value":"piano orto"}]}""", Evaluate("shared/sentence-buffer", "m.extractCommands('Ecco. [[OTTAVIO:show|piano orto]]')"));
    }

    [TestMethod]
    public void ForeignWordsAreSplitOut()
    {
        Assert.AreEqual("""[{"lang":"it","text":"Usi "},{"lang":"en","text":"app"},{"lang":"it","text":" e basta"}]""", Evaluate("shared/languages", "m.splitByLanguage(\"Usi l'{en|app} e basta\")"));
    }

    [TestMethod]
    public void AnEnglishWordGetsAnEnglishVoiceOfTheSameGender()
    {
        const string Voices = "[{name:'Diego Natural',lang:'it-IT'},{name:'Sonia Natural',lang:'en-GB'},{name:'Ryan Natural',lang:'en-GB'}]";
        Assert.AreEqual("\"Ryan Natural\"", Evaluate("shared/languages", $"(v => m.voiceFor('en', v[0], v).voice.name)({Voices})"));
    }

    [TestMethod]
    [DataRow("piano orto", "lavoro/orto/piano-orto.md")]
    [DataRow("il ricettario", "lavoro/cucina/ricettario.md")]
    [DataRow("diario orto", "lavoro/orto/DIARIO.md")]
    [DataRow("cosa devo seminare questo mese", null)]
    public void FindsTheRightNoteInTheDemoVault(string phrase, string? expected)
    {
        var map = JsonSerializer.Serialize(new MapBuilder(new Settings()).Build(), JsonSerializerOptions.Web);
        Assert.AreEqual(expected, JsonSerializer.Deserialize<string?>(Evaluate("notes/graph", $"new m.Graph({map}).find({Js(phrase)})?.node.id ?? null")));
    }
}
