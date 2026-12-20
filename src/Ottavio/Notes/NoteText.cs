using System.Text.RegularExpressions;

namespace Ottavio.Notes;

/// <summary>What can be learned from a note's Markdown text, without touching the disk.</summary>
sealed partial class NoteText
{
    const int PreviewLength = 320;
    readonly string body;
    readonly string frontMatter = "";

    public NoteText(string text)
    {
        body = text;
        if (FrontMatterBlock().Match(text) is { Success: true } match)
        {
            frontMatter = match.Groups[1].Value;
            body = text[match.Length..];
        }
    }

    // front-matter keys are accepted in English and in Italian
    public string Type => Field("type", "tipo");
    public string Date => IsoDate().Match(Field("date", "created", "data", "creato", "creata")).Value;
    public int Words => Word().Count(body);

    public IReadOnlyList<string> Tags =>
        [.. Tag().Matches(CodeBlock().Replace(body, "")).Select(m => m.Groups[1].Value).Distinct()];

    /// <summary>.md paths cited as [text](file.md).</summary>
    public IEnumerable<string> MarkdownLinks =>
        MarkdownLink().Matches(body).Select(m => Uri.UnescapeDataString(m.Groups[1].Value.Trim('<', '>')));

    /// <summary>Names cited as [[note]].</summary>
    public IEnumerable<string> WikiLinks =>
        WikiLink().Matches(body).Select(m => m.Groups[1].Value.Trim());

    public string Preview
    {
        get
        {
            var plain = Comment().Replace(CodeBlock().Replace(body, " "), " ");
            plain = LinkWithText().Replace(plain, "$1");
            plain = WikiLinkWithText().Replace(plain, "$1");
            var lines = plain.Split('\n')
                .Select(line => Emphasis().Replace(LinePrefix().Replace(line, ""), "").Trim())
                .Where(line => line.Length > 0 && !Rule().IsMatch(line));
            var preview = string.Join(" · ", lines);
            return preview.Length <= PreviewLength ? preview : preview[..(PreviewLength - 1)] + "…";
        }
    }

    string Field(params string[] names)
    {
        foreach (var line in frontMatter.Split('\n'))
        {
            var colon = line.IndexOf(':');
            if (colon > 0 && names.Contains(line[..colon].Trim())) return line[(colon + 1)..].Trim();
        }
        return "";
    }

    [GeneratedRegex(@"\A---\r?\n(.*?)\r?\n---\r?\n?", RegexOptions.Singleline)] private static partial Regex FrontMatterBlock();
    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}")] private static partial Regex IsoDate();
    [GeneratedRegex(@"\S+")] private static partial Regex Word();
    [GeneratedRegex(@"```.*?```", RegexOptions.Singleline)] private static partial Regex CodeBlock();
    [GeneratedRegex(@"<!--.*?-->", RegexOptions.Singleline)] private static partial Regex Comment();
    [GeneratedRegex(@"(?<=^|\s)#(\p{L}[\p{L}\p{N}_\-/]*)")] private static partial Regex Tag();
    [GeneratedRegex(@"\]\((<[^>]+\.md>|[^)\s#]+\.md)(?:#[^)]*)?\)")] private static partial Regex MarkdownLink();
    [GeneratedRegex(@"\[\[([^\]\|#]+)(?:#[^\]\|]*)?(?:\|[^\]]*)?\]\]")] private static partial Regex WikiLink();
    [GeneratedRegex(@"!?\[([^\]\[]*)\]\([^)]*\)")] private static partial Regex LinkWithText();
    [GeneratedRegex(@"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]")] private static partial Regex WikiLinkWithText();
    [GeneratedRegex(@"^\s*(#+\s|>|-\s\[.\]|[-*]\s|\d+\.\s)\s*")] private static partial Regex LinePrefix();
    [GeneratedRegex(@"[*`_|]")] private static partial Regex Emphasis();
    [GeneratedRegex(@"^-{3,}$")] private static partial Regex Rule();
}
