using System.Text.Json;
using Ottavio.Speech;
using Ottavio.Web;

namespace Ottavio.Extension;

/// <summary>Sends a request to the running Ottavio server and collects the final answer.</summary>
sealed class OttavioClient(AppPaths paths, Settings settings, HttpClient http)
{
    public sealed record Reply(string Text, bool IsError);

    public async Task<Reply> AskAsync(Workspace workspace, string text, bool allowWrites)
    {
        try
        {
            using var request = CreateRequest(workspace, "ask", new { text, allowWrites });
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            if (!response.IsSuccessStatusCode) return new($"Ottavio ha risposto con l'errore {(int)response.StatusCode}.", true);
            using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
            while (await reader.ReadLineAsync() is { } line)
                if (FinalReply(line) is { } reply) return reply;
            return new("Nessuna risposta.", true);
        }
        catch (Exception e) when (e is HttpRequestException or IOException) { return new("Il collegamento con Ottavio si è interrotto.", true); }
    }

    public async Task StopAsync(Workspace workspace)
    {
        using var request = CreateRequest(workspace, "stop", new { });
        (await http.SendAsync(request)).Dispose();
    }

    HttpRequestMessage CreateRequest(Workspace workspace, string command, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"http://localhost:{settings.Port}/api/{workspace.Slug()}/{command}") { Content = JsonContent.Create(body) };
        request.Headers.Add(RequestGuard.TokenHeader, AccessTokens.ReadFile(paths.Token(workspace)) ?? "");
        return request;
    }

    static Reply? FinalReply(string line)
    {
        if (!line.Contains("\"result\"", StringComparison.Ordinal)) return null;
        using var json = JsonDocument.Parse(line);
        var root = json.RootElement;
        if (root.GetProperty("type").GetString() != "result") return null;
        var text = root.TryGetProperty("result", out var result) ? result.GetString() ?? "" : "";
        var isError = root.TryGetProperty("is_error", out var error) && error.ValueKind == JsonValueKind.True;
        return new(ForeignWords.Strip(text).Trim() is { Length: > 0 } clean ? clean : "Fatto.", isError);
    }
}
