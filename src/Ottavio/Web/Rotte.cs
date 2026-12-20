using Ottavio.Base;
using Ottavio.Claude;
using Ottavio.Note;
using Ottavio.Sistema;
using Ottavio.Voce;

namespace Ottavio.Web;

static class Rotte
{
    sealed record RichiestaVoce(string? Testo, string? Voce);
    sealed record RichiestaAppunto(string? Testo);
    sealed record RichiestaFuoco(bool Attivo);

    public static void MappaRotte(this WebApplication app)
    {
        app.MapGet("/", () => Results.Redirect("/note"));
        app.MapGet("/ping", () => "ottavio");
        foreach (var ambito in Enum.GetValues<Ambito>())
        {
            app.MapGet("/" + ambito.Nome(), (CodiceAccesso codici) =>
                Results.Content(Risorsa.Leggi("Pagine." + ambito.Nome()).Replace("__CODICE__", codici[ambito]), "text/html; charset=utf-8"));

            var api = app.MapGroup("/api/" + ambito.Nome()).AddEndpointFilter(async (contesto, prossimo) =>
            {
                var http = contesto.HttpContext;
                var codici = http.RequestServices.GetRequiredService<CodiceAccesso>();
                if (!codici.Giusto(ambito, http.Request.Headers[Protezione.Intestazione])) return Results.StatusCode(StatusCodes.Status403Forbidden);
                http.RequestServices.GetRequiredService<Agenti>()[ambito].Visita();
                return await prossimo(contesto);
            });
            MappaComuni(api, ambito);
            if (ambito == Ambito.Note) MappaNote(api); else MappaPc(api);
        }
    }

    static void MappaComuni(RouteGroupBuilder api, Ambito ambito)
    {
        api.MapGet("/stato", async (Agenti agenti, IClaude claude, Impostazioni impostazioni, bool ricontrolla = false) =>
        {
            var stato = await claude.StatoAsync(ricontrolla);
            await agenti[ambito].PreparaAsync();
            return new { claude = stato.Trovato, stato.Collegato, agenti[ambito].Pronto, pcAperto = agenti[Ambito.Pc].PaginaAperta, programmi = ambito == Ambito.Note ? impostazioni.Programmi.Keys.Order() : null };
        });
        api.MapPost("/chiedi", async (Domanda domanda, Agenti agenti, HttpContext contesto) =>
        {
            if (string.IsNullOrWhiteSpace(domanda.Testo)) { contesto.Response.StatusCode = StatusCodes.Status400BadRequest; return; }
            contesto.Response.ContentType = "application/x-ndjson; charset=utf-8";
            try
            {
                await agenti[ambito].ChiediAsync(domanda, async riga =>
                {
                    await contesto.Response.WriteAsync(riga + "\n", contesto.RequestAborted);
                    await contesto.Response.Body.FlushAsync(contesto.RequestAborted);
                }, contesto.RequestAborted);
            }
            catch (OperationCanceledException) when (contesto.RequestAborted.IsCancellationRequested) { /* la pagina ha interrotto */ }
        });
        api.MapPost("/stop", (Agenti agenti) => agenti[ambito].Ferma());
        api.MapPost("/nuova", (Agenti agenti) => agenti[ambito].NuovaConversazioneAsync());
        api.MapGet("/voci", (Voci voci, CancellationToken fine) => voci.ElencoAsync(fine));
        api.MapPost("/voce", async (RichiestaVoce r, Voci voci, CancellationToken fine) =>
            string.IsNullOrWhiteSpace(r.Testo) ? Results.BadRequest()
            : await voci.LeggiAsync(r.Testo, r.Voce ?? "", fine) is { } audio ? Results.Bytes(audio, "audio/mpeg")
            : Results.StatusCode(StatusCodes.Status502BadGateway));
    }

    static void MappaNote(RouteGroupBuilder api)
    {
        api.MapGet("/mappa", (CostruttoreMappa mappa) => mappa.Costruisci());
        api.MapPost("/appunto", (RichiestaAppunto r, Appunti appunti) =>
            string.IsNullOrWhiteSpace(r.Testo) ? Results.BadRequest() : Results.Ok(new { file = appunti.Salva(r.Testo) }));
        api.MapPost("/apri", (Apertura.Richiesta r, Apertura apertura) =>
            apertura.Prova(r) ? Results.Ok() : Results.StatusCode(StatusCodes.Status403Forbidden));
        api.MapPost("/fuoco", (RichiestaFuoco r, PrimoPiano piano) => piano.Segna(r.Attivo));
    }

    static void MappaPc(RouteGroupBuilder api) =>
        api.MapGet("/sistema", (InfoSistema sistema, PrimoPiano piano) => new { stato = sistema.Leggi(), noteInPrimoPiano = piano.NoteDavanti });
}
