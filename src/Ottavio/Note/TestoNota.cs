using System.Text.RegularExpressions;

namespace Ottavio.Note;

/// <summary>Quello che si ricava dal testo Markdown di una nota, senza toccare il disco.</summary>
sealed partial class TestoNota
{
    const int LunghezzaAnteprima = 320;
    readonly string corpo;
    readonly string intestazione = "";

    public TestoNota(string testo)
    {
        corpo = testo;
        if (Intestazione().Match(testo) is { Success: true } m)
        {
            intestazione = m.Groups[1].Value;
            corpo = testo[m.Length..];
        }
    }

    public string Tipo => Campo("tipo");
    public string Data => DataIso().Match(Campo("data", "creato", "creata")).Value;
    public int Parole => Parola().Count(corpo);

    public IReadOnlyList<string> Etichette =>
        [.. Etichetta().Matches(BloccoCodice().Replace(corpo, "")).Select(m => m.Groups[1].Value).Distinct()];

    /// <summary>Percorsi .md citati come [testo](file.md).</summary>
    public IEnumerable<string> CollegamentiMarkdown =>
        CollegamentoMarkdown().Matches(corpo).Select(m => Uri.UnescapeDataString(m.Groups[1].Value.Trim('<', '>')));

    /// <summary>Nomi citati come [[nota]].</summary>
    public IEnumerable<string> CollegamentiWiki =>
        CollegamentoWiki().Matches(corpo).Select(m => m.Groups[1].Value.Trim());

    public string Anteprima
    {
        get
        {
            var pulito = Commento().Replace(BloccoCodice().Replace(corpo, " "), " ");
            pulito = LinkConTesto().Replace(pulito, "$1");
            pulito = WikiConTesto().Replace(pulito, "$1");
            var righe = pulito.Split('\n')
                .Select(r => Enfasi().Replace(InizioRiga().Replace(r, ""), "").Trim())
                .Where(r => r.Length > 0 && !Separatore().IsMatch(r));
            var anteprima = string.Join(" · ", righe);
            return anteprima.Length <= LunghezzaAnteprima ? anteprima : anteprima[..(LunghezzaAnteprima - 1)] + "…";
        }
    }

    string Campo(params string[] nomi)
    {
        foreach (var riga in intestazione.Split('\n'))
        {
            var due = riga.IndexOf(':');
            if (due > 0 && nomi.Contains(riga[..due].Trim())) return riga[(due + 1)..].Trim();
        }
        return "";
    }

    [GeneratedRegex(@"\A---\r?\n(.*?)\r?\n---\r?\n?", RegexOptions.Singleline)] private static partial Regex Intestazione();
    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}")] private static partial Regex DataIso();
    [GeneratedRegex(@"\S+")] private static partial Regex Parola();
    [GeneratedRegex(@"```.*?```", RegexOptions.Singleline)] private static partial Regex BloccoCodice();
    [GeneratedRegex(@"<!--.*?-->", RegexOptions.Singleline)] private static partial Regex Commento();
    [GeneratedRegex(@"(?<=^|\s)#(\p{L}[\p{L}\p{N}_\-/]*)")] private static partial Regex Etichetta();
    [GeneratedRegex(@"\]\((<[^>]+\.md>|[^)\s#]+\.md)(?:#[^)]*)?\)")] private static partial Regex CollegamentoMarkdown();
    [GeneratedRegex(@"\[\[([^\]\|#]+)(?:#[^\]\|]*)?(?:\|[^\]]*)?\]\]")] private static partial Regex CollegamentoWiki();
    [GeneratedRegex(@"!?\[([^\]\[]*)\]\([^)]*\)")] private static partial Regex LinkConTesto();
    [GeneratedRegex(@"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]")] private static partial Regex WikiConTesto();
    [GeneratedRegex(@"^\s*(#+\s|>|-\s\[.\]|[-*]\s|\d+\.\s)\s*")] private static partial Regex InizioRiga();
    [GeneratedRegex(@"[*`_|]")] private static partial Regex Enfasi();
    [GeneratedRegex(@"^-{3,}$")] private static partial Regex Separatore();
}
