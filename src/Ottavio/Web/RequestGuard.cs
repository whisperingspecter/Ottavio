namespace Ottavio.Web;

/// <summary>Only Ottavio's own pages, opened on this PC, get an answer.</summary>
static class RequestGuard
{
    public const string TokenHeader = "X-Ottavio-Token";

    const string ContentSecurityPolicy = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; media-src blob:; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

    public static void UseRequestGuard(this WebApplication app) => app.Use(async (context, next) =>
    {
        var headers = context.Response.Headers;
        headers.ContentSecurityPolicy = ContentSecurityPolicy;
        headers.CacheControl = "no-store";
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "no-referrer";
        if (IsAllowed(context)) await next();
        else context.Response.StatusCode = StatusCodes.Status403Forbidden;
    });

    static bool IsAllowed(HttpContext context)
    {
        var request = context.Request;
        // DNS rebinding: an outside site can point its own name at 127.0.0.1, so the Host must really be this PC
        if (request.Host.Host is not ("localhost" or "127.0.0.1") || request.Host.Port != context.Connection.LocalPort) return false;
        if (request.Headers.Origin is [{ Length: > 0 } origin] && origin != $"http://{request.Host}") return false;
        return request.Headers["Sec-Fetch-Site"] is not [{ } site] || site is "same-origin" or "none";
    }
}
