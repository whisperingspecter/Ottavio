using System.Security.Cryptography;
using System.Text;

namespace Ottavio.Web;

/// <summary>
/// Every API call must carry its workspace's token. A token is created once and then kept,
/// so a page that is already open reconnects by itself when the program restarts.
/// </summary>
sealed class AccessTokens
{
    const int Bytes = 32;
    readonly Dictionary<Workspace, string> tokens;

    public AccessTokens(AppPaths paths) => tokens = Enum.GetValues<Workspace>().ToDictionary(w => w, w => ReadOrCreate(paths.Token(w)));

    public string this[Workspace workspace] => tokens[workspace];

    public bool IsValid(Workspace workspace, string? token) => token is not null &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(tokens[workspace]));

    /// <returns>The token stored in the file, or null if it is missing or malformed.</returns>
    public static string? ReadFile(string file)
    {
        if (!File.Exists(file)) return null;
        var token = File.ReadAllText(file).Trim();
        return token.Length == Bytes * 2 && token.All(char.IsAsciiHexDigit) ? token : null;
    }

    static string ReadOrCreate(string file)
    {
        if (ReadFile(file) is { } token) return token;
        token = RandomNumberGenerator.GetHexString(Bytes * 2, lowercase: true);
        File.WriteAllText(file, token);
        return token;
    }
}
