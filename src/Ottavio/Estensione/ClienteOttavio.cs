using System.Text.Json;
using Ottavio.Base;
using Ottavio.Web;

namespace Ottavio.Estensione;

/// <summary>Manda una richiesta al server di Ottavio e ne raccoglie la risposta finale.</summary>
sealed class ClienteOttavio(Percorsi percorsi, Impostazioni impostazioni, HttpClient http)
{
    public sealed record Risposta(string Testo, bool Errore);

    public async Task<Risposta> ChiediAsync(Ambito ambito, string testo, bool scrittura)
    {
        try
        {
            using var richiesta = Richiesta(ambito, "chiedi", new { testo, scrittura });
            using var risposta = await http.SendAsync(richiesta, HttpCompletionOption.ResponseHeadersRead);
            if (!risposta.IsSuccessStatusCode) return new($"Ottavio ha risposto con l'errore {(int)risposta.StatusCode}.", true);
            using var lettore = new StreamReader(await risposta.Content.ReadAsStreamAsync());
            while (await lettore.ReadLineAsync() is { } riga)
                if (Finale(riga) is { } finale) return finale;
            return new("Nessuna risposta.", true);
        }
        catch (Exception e) when (e is HttpRequestException or IOException) { return new("Il collegamento con Ottavio si è interrotto.", true); }
    }

    public async Task FermaAsync(Ambito ambito)
    {
        using var richiesta = Richiesta(ambito, "stop", new { });
        (await http.SendAsync(richiesta)).Dispose();
    }

    HttpRequestMessage Richiesta(Ambito ambito, string comando, object corpo)
    {
        var richiesta = new HttpRequestMessage(HttpMethod.Post, $"http://localhost:{impostazioni.Porta}/api/{ambito.Nome()}/{comando}") { Content = JsonContent.Create(corpo) };
        richiesta.Headers.Add(Protezione.Intestazione, CodiceAccesso.Leggi(percorsi.Codice(ambito)) ?? "");
        return richiesta;
    }

    static Risposta? Finale(string riga)
    {
        if (!riga.Contains("\"result\"")) return null;
        using var json = JsonDocument.Parse(riga);
        var radice = json.RootElement;
        if (radice.GetProperty("type").GetString() != "result") return null;
        var testo = radice.TryGetProperty("result", out var r) ? r.GetString() ?? "" : "";
        var errore = radice.TryGetProperty("is_error", out var e) && e.ValueKind == JsonValueKind.True;
        return new(Voce.ParoleStraniere.Togli(testo).Trim() is { Length: > 0 } pulito ? pulito : "Fatto.", errore);
    }
}
