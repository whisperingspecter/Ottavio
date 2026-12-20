using System.Security;
using System.Text.RegularExpressions;

namespace Ottavio.Voce;

/// <summary>Le parole segnate {en|feedback}: si tolgono i segni o si traducono in SSML.</summary>
static partial class ParoleStraniere
{
    static readonly Dictionary<string, string> Lingue = new(StringComparer.OrdinalIgnoreCase)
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

    public static string Togli(string testo) => Graffe().Replace(Segno().Replace(testo, "$2"), "");

    public static string InSsml(string testo, string voce, bool conLingue)
    {
        var corpo = Segno().Replace(SecurityElement.Escape(testo), m =>
            conLingue && Lingue.TryGetValue(m.Groups[1].Value, out var lingua) ? $"<lang xml:lang=\"{lingua}\">{m.Groups[2].Value}</lang>" : m.Groups[2].Value);
        return "<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"it-IT\">" +
            $"<voice name=\"{SecurityElement.Escape(voce)}\">{Graffe().Replace(corpo, "")}</voice></speak>";
    }

    [GeneratedRegex(@"\{([a-zA-Z]{2})\|([^{}]*)\}")] private static partial Regex Segno();
    [GeneratedRegex(@"[{}]")] private static partial Regex Graffe();
}
