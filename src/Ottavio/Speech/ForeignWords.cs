using System.Security;
using System.Text.RegularExpressions;

namespace Ottavio.Speech;

/// <summary>Words marked as {en|feedback}: the marks are either stripped or turned into SSML language switches.</summary>
static partial class ForeignWords
{
    static readonly Dictionary<string, string> Locales = new(StringComparer.OrdinalIgnoreCase)
    {
        ["en"] = "en-GB",
        ["de"] = "de-DE",
        ["fr"] = "fr-FR",
        ["es"] = "es-ES",
        ["pt"] = "pt-PT",
        ["ja"] = "ja-JP",
        ["zh"] = "zh-CN",
        ["ru"] = "ru-RU",
        ["nl"] = "nl-NL",
        ["sv"] = "sv-SE",
        ["pl"] = "pl-PL",
        ["ko"] = "ko-KR",
        ["el"] = "el-GR",
        ["ar"] = "ar-SA",
    };

    public static string Strip(string text) => Braces().Replace(Marked().Replace(text, "$2"), "");

    public static string ToSsml(string text, string voice, bool switchLanguages)
    {
        var body = Marked().Replace(SecurityElement.Escape(text), m =>
            switchLanguages && Locales.TryGetValue(m.Groups[1].Value, out var locale) ? $"<lang xml:lang=\"{locale}\">{m.Groups[2].Value}</lang>" : m.Groups[2].Value);
        return "<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"it-IT\">" +
            $"<voice name=\"{SecurityElement.Escape(voice)}\">{Braces().Replace(body, "")}</voice></speak>";
    }

    [GeneratedRegex(@"\{([a-zA-Z]{2})\|([^{}]*)\}")] private static partial Regex Marked();
    [GeneratedRegex(@"[{}]")] private static partial Regex Braces();
}
