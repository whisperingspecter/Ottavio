using System.Security.Cryptography;
using System.Text;
using Ottavio.Base;

namespace Ottavio.Web;

/// <summary>
/// Ogni comando deve portare il codice del suo ambito. Il codice nasce la prima volta e resta lo stesso,
/// così una pagina già aperta si ricollega da sola se il programma riparte.
/// </summary>
sealed class CodiceAccesso
{
    const int Byte = 32;
    readonly Dictionary<Ambito, string> codici;

    public CodiceAccesso(Percorsi percorsi) => codici = Enum.GetValues<Ambito>().ToDictionary(a => a, a => LeggiOCrea(percorsi.Codice(a)));

    public string this[Ambito ambito] => codici[ambito];

    public bool Giusto(Ambito ambito, string? codice) => codice is not null &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(codice), Encoding.UTF8.GetBytes(codici[ambito]));

    public static string? Leggi(string file)
    {
        if (!File.Exists(file)) return null;
        var codice = File.ReadAllText(file).Trim();
        return codice.Length == Byte * 2 && codice.All(char.IsAsciiHexDigit) ? codice : null;
    }

    static string LeggiOCrea(string file)
    {
        if (Leggi(file) is { } codice) return codice;
        codice = RandomNumberGenerator.GetHexString(Byte * 2, lowercase: true);
        File.WriteAllText(file, codice);
        return codice;
    }
}
