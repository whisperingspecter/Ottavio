using System.Globalization;
using System.Text.Json;

namespace Ottavio.Claude;

sealed record Domanda(string Testo, string? Modello = null, bool Scrittura = false);

/// <summary>
/// Una conversazione con Claude, un turno alla volta. Il processo resta acceso tra una domanda e l'altra,
/// così la prima parola arriva in fretta. Una domanda nuova interrompe quella in corso.
/// </summary>
sealed class Agente(Mestiere mestiere, IClaude claude, TimeProvider orologio, ILogger<Agente> registro) : IDisposable
{
    static readonly TimeSpan AttesaInterruzione = TimeSpan.FromSeconds(8);
    static readonly TimeSpan RiposoDopo = TimeSpan.FromMinutes(20);
    static readonly CultureInfo Italiano = CultureInfo.GetCultureInfo("it-IT");

    readonly SemaphoreSlim turno = new(1);
    CancellationTokenSource? inCorso;
    ISessioneClaude? sessione;
    (string Modello, bool Scrittura) configurazione = ("sonnet", false);
    string? conversazione;
    long ultimaVisita = orologio.GetTimestamp() - 60 * orologio.TimestampFrequency;   // nessuna visita recente

    public bool Pronto => sessione is { Attiva: true };

    /// <summary>La pagina è aperta: serve a sapere quando spegnere Claude.</summary>
    public void Visita() => Interlocked.Exchange(ref ultimaVisita, orologio.GetTimestamp());

    public bool PaginaAperta => orologio.GetElapsedTime(Interlocked.Read(ref ultimaVisita)) < TimeSpan.FromSeconds(25);

    public async Task ChiediAsync(Domanda domanda, Func<string, Task> scrivi, CancellationToken richiesta)
    {
        using var mio = CancellationTokenSource.CreateLinkedTokenSource(richiesta);
        Annulla(Interlocked.Exchange(ref inCorso, mio));
        await turno.WaitAsync(richiesta);
        try
        {
            if (mio.IsCancellationRequested) return;
            mio.CancelAfter(mestiere.TempoMassimo);
            await TurnoAsync(domanda, scrivi, mio.Token);
        }
        catch (OperationCanceledException) when (!richiesta.IsCancellationRequested) { await scrivi(Esito("interrotto")); }
        finally
        {
            Interlocked.CompareExchange(ref inCorso, null, mio);
            turno.Release();
        }
    }

    async Task TurnoAsync(Domanda domanda, Func<string, Task> scrivi, CancellationToken fine)
    {
        var stato = await claude.StatoAsync();
        if (!stato.Trovato) { await scrivi(Esito("Claude Code non trovato")); return; }
        if (!stato.Collegato) { await scrivi(Esito("Not logged in")); return; }

        var voluta = (Mestiere.Modello(domanda.Modello), domanda.Scrittura);
        if (!Pronto || voluta != configurazione) Accendi(voluta);

        var ora = orologio.GetLocalNow().ToString("dddd dd/MM/yyyy HH:mm", Italiano);
        var attiva = sessione!;
        try
        {
            await attiva.InviaAsync(new { type = "user", message = new { role = "user", content = $"(Ora attuale: {ora})\n{domanda.Testo}" } });
            await foreach (var riga in attiva.Righe.ReadAllAsync(fine))
            {
                var (tipo, id) = Leggi(riga);
                conversazione = id ?? conversazione;
                await scrivi(riga);
                if (tipo == "result") return;
            }
        }
        catch (Exception e) when (e is OperationCanceledException or IOException)
        {
            await InterrompiAsync(attiva);
            throw new OperationCanceledException(fine);
        }
        Spegni();
        conversazione = null;   // potrebbe essere proprio quella a non riaprirsi
        registro.ClaudeChiusoAMeta();
        await scrivi(Esito("Claude si è chiuso durante la risposta"));
    }

    /// <summary>Chiede a Claude di fermarsi e consuma il resto del turno; se non risponde chiude il processo.</summary>
    async Task InterrompiAsync(ISessioneClaude attiva)
    {
        using var limite = new CancellationTokenSource(AttesaInterruzione, orologio);
        try
        {
            await attiva.InviaAsync(new { type = "control_request", request_id = "stop-" + Guid.NewGuid().ToString("N")[..8], request = new { subtype = "interrupt" } });
            await foreach (var riga in attiva.Righe.ReadAllAsync(limite.Token))
                if (Leggi(riga).Tipo == "result") return;
        }
        catch (Exception e) when (e is OperationCanceledException or IOException or InvalidOperationException) { /* chiudo sotto */ }
        Spegni();
    }

    public void Ferma() => Annulla(Volatile.Read(ref inCorso));

    public async Task NuovaConversazioneAsync()
    {
        Ferma();
        await turno.WaitAsync();
        try { Spegni(); conversazione = null; }
        finally { turno.Release(); }
        await PreparaAsync();
    }

    /// <summary>Accende Claude in anticipo, se non sta già lavorando.</summary>
    public async Task PreparaAsync()
    {
        if (Pronto || !(await claude.StatoAsync()).Collegato || !await turno.WaitAsync(0)) return;
        try { if (!Pronto) Accendi(configurazione); }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { registro.ClaudeNonParte(e); }
        finally { turno.Release(); }
    }

    /// <summary>Spegne Claude se nessuna pagina è aperta da un po'.</summary>
    public void RiposaSeInattivo()
    {
        if (orologio.GetElapsedTime(Interlocked.Read(ref ultimaVisita)) < RiposoDopo || !turno.Wait(0)) return;
        try { Spegni(); }
        finally { turno.Release(); }
    }

    void Accendi((string Modello, bool Scrittura) voluta)
    {
        Spegni();
        configurazione = voluta;
        sessione = claude.Avvia(mestiere.Cartella, mestiere.Argomenti(voluta.Modello, voluta.Scrittura, conversazione));
    }

    void Spegni()
    {
        sessione?.Dispose();
        sessione = null;
    }

    static void Annulla(CancellationTokenSource? origine)
    {
        try { origine?.Cancel(); }
        catch (ObjectDisposedException) { /* quel turno è già finito */ }
    }

    static (string? Tipo, string? Conversazione) Leggi(string riga)
    {
        try
        {
            using var json = JsonDocument.Parse(riga);
            return (Testo(json.RootElement, "type"), Testo(json.RootElement, "session_id"));
        }
        catch (JsonException) { return default; }

        static string? Testo(JsonElement e, string nome) =>
            e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    }

    static string Esito(string errore) => JsonSerializer.Serialize(new { type = "result", is_error = true, result = errore });

    public void Dispose() => Spegni();
}
