using System.Text.Json;
using Jint;
using Ottavio.Note;

namespace Ottavio.Test;

/// <summary>La logica JavaScript delle pagine, eseguita da un interprete dentro i test.</summary>
[TestClass]
public sealed class PaginaTest
{
    readonly Engine motore = new(o => o.EnableModules(Path.Combine(AppContext.BaseDirectory, "wwwroot", "js")));

    /// <summary>Esegue un'espressione con le funzioni di un modulo e ne restituisce il risultato in JSON.</summary>
    string Esegui(string modulo, string espressione)
    {
        motore.Modules.Add("prova", $"import * as m from './{modulo}.js'; export const esito = JSON.stringify({espressione});");
        return motore.Modules.Import("prova").Get("esito").AsString();
    }

    static string Js(string testo) => JsonSerializer.Serialize(testo);

    [TestMethod]
    [DataRow("Il 2026-03-04 ho letto 3 GB al 50%", "Il 4 marzo 2026 ho letto 3 giga al 50 per cento")]
    [DataRow(@"Aperto C:\Utenti\note.txt, ecco", "Aperto note.txt, ecco")]
    [DataRow("**Vedi** [qui](https://a.it) https://b.it 🎩", "Vedi qui il link")]
    public void IlTestoDiventaParlato(string scritto, string detto) =>
        Assert.AreEqual(detto, JsonSerializer.Deserialize<string>(Esegui("comune/testo", $"m.perVoce({Js(scritto)})")));

    [TestMethod]
    public void LeFrasiLungheSiDividonoSenzaPerdereParole()
    {
        var testo = string.Join(' ', Enumerable.Repeat("parola dopo parola, sempre avanti", 30));
        var pezzi = JsonSerializer.Deserialize<string[]>(Esegui("comune/testo", $"m.frasi({Js(testo)})"))!;
        Assert.IsTrue(pezzi.All(p => p.Length <= 260));
        Assert.AreEqual(testo.Replace(" ", ""), string.Concat(pezzi).Replace(" ", ""));
    }

    [TestMethod]
    [DataRow("Ottavio, apri la Home", true, null, "apri la Home")]
    [DataRow("ehi ottavio che ore sono?", true, null, "che ore sono?")]
    [DataRow("Ottavio PC apri YouTube", true, "pc", "apri YouTube")]
    [DataRow("Ottavio delle note, riepilogo", true, "note", "riepilogo")]
    [DataRow("Ottavio", true, null, "")]
    [DataRow("L'ottavo posto", false, null, "L'ottavo posto")]
    public void CapisceQuandoÈChiamatoEDaChi(string frase, bool chiamato, string? per, string resto)
    {
        using var json = JsonDocument.Parse(Esegui("comune/chiamata", $"m.leggiChiamata({Js(frase)})"));
        Assert.AreEqual(chiamato, json.RootElement.GetProperty("chiamato").GetBoolean());
        Assert.AreEqual(per, json.RootElement.GetProperty("per").GetString());
        Assert.AreEqual(resto, json.RootElement.GetProperty("resto").GetString());
    }

    [TestMethod]
    public void RiconosceLaPropriaVoceDalleCasse()
    {
        Assert.AreEqual("true", Esegui("comune/chiamata", "m.eco('ho trovato tre note', 'Signore, ho trovato tre note sul pane.')"));
    }

    [TestMethod]
    public void LaRispostaSiRicomponeAFrasiIntere()
    {
        const string Prova = """
            (() => { const f = new m.Frasario();
              return ['Ecco. Guardi', ' {en|machine. ', 'learning} qui. Poi ', '[[OTTAVIO:apri-url|https://a.it/b. ', 'c]] fine'].map(p => f.aggiungi(p)).concat(f.svuota()); })()
            """;
        var pezzi = JsonSerializer.Deserialize<string[]>(Esegui("comune/frasario", Prova))!;
        CollectionAssert.AreEqual(new[] { "Ecco.", "", " Guardi {en|machine. learning} qui.", "", "", " Poi [[OTTAVIO:apri-url|https://a.it/b. c]] fine" }, pezzi, string.Join("|", pezzi));
    }

    [TestMethod]
    public void IComandiPerLaPaginaNonSiLeggono()
    {
        Assert.AreEqual("""{"testo":"Ecco.","comandi":[{"nome":"mostra","valore":"piano orto"}]}""", Esegui("comune/frasario", "m.separaComandi('Ecco. [[OTTAVIO:mostra|piano orto]]')"));
    }

    [TestMethod]
    public void LeParoleStraniereSiSeparano()
    {
        Assert.AreEqual("""[{"lingua":"it","testo":"Usi "},{"lingua":"en","testo":"app"},{"lingua":"it","testo":" e basta"}]""", Esegui("comune/lingue", "m.perLingua(\"Usi l'{en|app} e basta\")"));
    }

    [TestMethod]
    public void PerUnaParolaInglesePrendeUnaVoceIngleseDelloStessoGenere()
    {
        const string Voci = "[{name:'Diego Natural',lang:'it-IT'},{name:'Sonia Natural',lang:'en-GB'},{name:'Ryan Natural',lang:'en-GB'}]";
        Assert.AreEqual("\"Ryan Natural\"", Esegui("comune/lingue", $"(v => m.vocePer('en', v[0], v).voce.name)({Voci})"));
    }

    [TestMethod]
    [DataRow("piano orto", "lavoro/orto/piano-orto.md")]
    [DataRow("il ricettario", "lavoro/cucina/ricettario.md")]
    [DataRow("diario orto", "lavoro/orto/DIARIO.md")]
    [DataRow("cosa devo seminare questo mese", null)]
    public void TrovaLaNotaGiustaNellaMappaDiProva(string frase, string? attesa)
    {
        var mappa = JsonSerializer.Serialize(new CostruttoreMappa(new Impostazioni()).Costruisci(), JsonSerializerOptions.Web);
        Assert.AreEqual(attesa, JsonSerializer.Deserialize<string?>(Esegui("note/grafo", $"new m.Grafo({mappa}).cerca({Js(frase)})?.nodo.id ?? null")));
    }
}
