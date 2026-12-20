namespace Ottavio.Web;

/// <summary>Risponde solo alle proprie pagine aperte su questo PC.</summary>
static class Protezione
{
    public const string Intestazione = "X-Ottavio-Codice";

    const string Contenuti = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; media-src blob:; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

    public static void UsaProtezione(this WebApplication app) => app.Use(async (contesto, prossimo) =>
    {
        var risposta = contesto.Response.Headers;
        risposta.ContentSecurityPolicy = Contenuti;
        risposta.CacheControl = "no-store";
        risposta.XContentTypeOptions = "nosniff";
        risposta["Referrer-Policy"] = "no-referrer";
        if (Consentita(contesto)) await prossimo();
        else contesto.Response.StatusCode = StatusCodes.Status403Forbidden;
    });

    static bool Consentita(HttpContext contesto)
    {
        var richiesta = contesto.Request;
        // un sito esterno può puntare il suo nome a 127.0.0.1: il nome richiesto deve essere davvero questo PC
        if (richiesta.Host.Host is not ("localhost" or "127.0.0.1") || richiesta.Host.Port != contesto.Connection.LocalPort) return false;
        if (richiesta.Headers.Origin is [{ Length: > 0 } origine] && origine != $"http://{richiesta.Host}") return false;
        return richiesta.Headers["Sec-Fetch-Site"] is not [{ } sito] || sito is "same-origin" or "none";
    }
}
