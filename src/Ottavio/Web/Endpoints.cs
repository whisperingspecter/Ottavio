using Ottavio.Claude;
using Ottavio.Machine;
using Ottavio.Notes;
using Ottavio.Speech;

namespace Ottavio.Web;

static class Endpoints
{
    sealed record SpeakRequest(string? Text, string? Voice);
    sealed record InboxRequest(string? Text);
    sealed record FocusRequest(bool Active);

    public static void MapOttavioEndpoints(this WebApplication app)
    {
        app.MapGet("/", () => Results.Redirect("/notes"));
        app.MapGet("/ping", () => "ottavio");
        foreach (var workspace in Enum.GetValues<Workspace>())
        {
            app.MapGet("/" + workspace.Slug(), (AccessTokens tokens) =>
                Results.Content(EmbeddedText.Read("Pages." + workspace.Slug()).Replace("__TOKEN__", tokens[workspace], StringComparison.Ordinal), "text/html; charset=utf-8"));

            var api = app.MapGroup("/api/" + workspace.Slug()).AddEndpointFilter(async (context, next) =>
            {
                var http = context.HttpContext;
                var tokens = http.RequestServices.GetRequiredService<AccessTokens>();
                if (!tokens.IsValid(workspace, http.Request.Headers[RequestGuard.TokenHeader])) return Results.StatusCode(StatusCodes.Status403Forbidden);
                http.RequestServices.GetRequiredService<Agents>()[workspace].RecordVisit();
                return await next(context);
            });
            MapShared(api, workspace);
            if (workspace == Workspace.Notes) MapNotes(api); else MapPc(api);
        }
    }

    static void MapShared(RouteGroupBuilder api, Workspace workspace)
    {
        api.MapGet("/status", async (Agents agents, IClaude claude, Settings settings, bool refresh = false) =>
        {
            var status = await claude.GetStatusAsync(refresh);
            await agents[workspace].WarmUpAsync();
            return new
            {
                claudeFound = status.Found,
                status.LoggedIn,
                agents[workspace].IsReady,
                pcPageOpen = agents[Workspace.Pc].IsPageOpen,
                programs = workspace == Workspace.Notes ? settings.Programs.Keys.Order() : null,
            };
        });
        // the answer is streamed as NDJSON: Claude's own events, one per line, as they arrive
        api.MapPost("/ask", async (Question question, Agents agents, HttpContext context) =>
        {
            if (string.IsNullOrWhiteSpace(question.Text)) { context.Response.StatusCode = StatusCodes.Status400BadRequest; return; }
            context.Response.ContentType = "application/x-ndjson; charset=utf-8";
            try
            {
                await agents[workspace].AskAsync(question, async line =>
                {
                    await context.Response.WriteAsync(line + "\n", context.RequestAborted);
                    await context.Response.Body.FlushAsync(context.RequestAborted);
                }, context.RequestAborted);
            }
            catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested) { /* the page hung up */ }
        });
        api.MapPost("/stop", (Agents agents) => agents[workspace].Stop());
        api.MapPost("/new", (Agents agents) => agents[workspace].StartNewConversationAsync());
        api.MapGet("/voices", (SpeechRouter speech, CancellationToken cancellation) => speech.ListVoicesAsync(cancellation));
        api.MapPost("/speak", async (SpeakRequest request, SpeechRouter speech, CancellationToken cancellation) =>
            string.IsNullOrWhiteSpace(request.Text) ? Results.BadRequest()
            : await speech.SynthesizeAsync(request.Text, request.Voice ?? "", cancellation) is { } audio ? Results.Bytes(audio, "audio/mpeg")
            : Results.StatusCode(StatusCodes.Status502BadGateway));
    }

    static void MapNotes(RouteGroupBuilder api)
    {
        api.MapGet("/map", (MapBuilder map) => map.Build());
        api.MapPost("/inbox", (InboxRequest request, Inbox inbox) =>
            string.IsNullOrWhiteSpace(request.Text) ? Results.BadRequest() : Results.Ok(new { file = inbox.Save(request.Text) }));
        api.MapPost("/open", (Launcher.Request request, Launcher launcher) =>
            launcher.TryOpen(request) ? Results.Ok() : Results.StatusCode(StatusCodes.Status403Forbidden));
        api.MapPost("/focus", (FocusRequest request, FocusTracker focus) => focus.Report(request.Active));
    }

    static void MapPc(RouteGroupBuilder api) =>
        api.MapGet("/system", (SystemMonitor monitor, FocusTracker focus) => new { status = monitor.Read(), notesInFront = focus.NotesInFront });
}
