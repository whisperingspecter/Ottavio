using System.ComponentModel;
using System.Globalization;
using System.Text.Json;

namespace Ottavio.Claude;

sealed record Question(string Text, string? Model = null, bool AllowWrites = false);

/// <summary>
/// One conversation with Claude, one turn at a time. The process stays alive between questions,
/// so the first word of an answer arrives quickly. A new question interrupts the one in progress.
/// </summary>
sealed class Agent(AgentProfile profile, IClaude claude, TimeProvider clock, ILogger<Agent> logger) : IDisposable
{
    static readonly TimeSpan InterruptGracePeriod = TimeSpan.FromSeconds(8);
    static readonly TimeSpan IdleShutdown = TimeSpan.FromMinutes(20);
    static readonly TimeSpan PageHeartbeat = TimeSpan.FromSeconds(25);
    static readonly CultureInfo Italian = CultureInfo.GetCultureInfo("it-IT");

    // Shown and spoken by the page, so they are in the interface language.
    internal const string NotFound = "Claude Code non trovato";
    internal const string NotLoggedIn = "Not logged in";
    internal const string Interrupted = "interrotto";
    internal const string ExitedMidAnswer = "Claude si è chiuso durante la risposta";

    readonly SemaphoreSlim turnGate = new(1);
    CancellationTokenSource? currentTurn;
    IClaudeSession? session;
    (string Model, bool AllowWrites) configuration = (AgentProfile.DefaultModel, false);
    string? sessionId;
    long lastVisit = clock.GetTimestamp() - 60 * clock.TimestampFrequency;   // no recent visit

    public bool IsReady => session is { IsAlive: true };

    /// <summary>Called on every request from the page: tells when Claude may be shut down.</summary>
    public void RecordVisit() => Interlocked.Exchange(ref lastVisit, clock.GetTimestamp());

    public bool IsPageOpen => SinceLastVisit < PageHeartbeat;
    TimeSpan SinceLastVisit => clock.GetElapsedTime(Interlocked.Read(ref lastVisit));

    public async Task AskAsync(Question question, Func<string, Task> write, CancellationToken requestAborted)
    {
        using var mine = CancellationTokenSource.CreateLinkedTokenSource(requestAborted);
        Cancel(Interlocked.Exchange(ref currentTurn, mine));
        await turnGate.WaitAsync(requestAborted);
        try
        {
            if (mine.IsCancellationRequested) return;
            mine.CancelAfter(profile.MaxTurnDuration);
            await RunTurnAsync(question, write, mine.Token);
        }
        catch (OperationCanceledException) when (!requestAborted.IsCancellationRequested) { await write(ErrorResult(Interrupted)); }
        finally
        {
            Interlocked.CompareExchange(ref currentTurn, null, mine);
            turnGate.Release();
        }
    }

    async Task RunTurnAsync(Question question, Func<string, Task> write, CancellationToken cancellation)
    {
        var status = await claude.GetStatusAsync();
        if (!status.Found) { await write(ErrorResult(NotFound)); return; }
        if (!status.LoggedIn) { await write(ErrorResult(NotLoggedIn)); return; }

        var wanted = (AgentProfile.Model(question.Model), question.AllowWrites);
        if (!IsReady || wanted != configuration) StartSession(wanted);

        var now = clock.GetLocalNow().ToString("dddd dd/MM/yyyy HH:mm", Italian);
        var active = session!;
        try
        {
            await active.SendAsync(new { type = "user", message = new { role = "user", content = $"(Ora attuale: {now})\n{question.Text}" } });
            await foreach (var line in active.Lines.ReadAllAsync(cancellation))
            {
                var (type, id) = Parse(line);
                sessionId = id ?? sessionId;
                await write(line);
                if (type == "result") return;
            }
        }
        catch (Exception e) when (e is OperationCanceledException or IOException)
        {
            await InterruptAsync(active);
            throw new OperationCanceledException(cancellation);
        }
        StopSession();
        sessionId = null;   // that very session might be the one that cannot be resumed
        logger.ClaudeExitedMidAnswer();
        await write(ErrorResult(ExitedMidAnswer));
    }

    /// <summary>Asks Claude to stop and drains the rest of the turn; kills the process if it does not comply.</summary>
    async Task InterruptAsync(IClaudeSession active)
    {
        using var grace = new CancellationTokenSource(InterruptGracePeriod, clock);
        try
        {
            await active.SendAsync(new { type = "control_request", request_id = "stop-" + Guid.NewGuid().ToString("N")[..8], request = new { subtype = "interrupt" } });
            await foreach (var line in active.Lines.ReadAllAsync(grace.Token))
                if (Parse(line).Type == "result") return;
        }
        catch (Exception e) when (e is OperationCanceledException or IOException or InvalidOperationException) { /* killed below */ }
        StopSession();
    }

    public void Stop() => Cancel(Volatile.Read(ref currentTurn));

    public async Task StartNewConversationAsync()
    {
        Stop();
        await turnGate.WaitAsync();
        try { StopSession(); sessionId = null; }
        finally { turnGate.Release(); }
        await WarmUpAsync();
    }

    /// <summary>Starts Claude ahead of the first question, unless it is busy.</summary>
    public async Task WarmUpAsync()
    {
        if (IsReady || !(await claude.GetStatusAsync()).LoggedIn || !await turnGate.WaitAsync(0)) return;
        try { if (!IsReady) StartSession(configuration); }
        catch (Exception e) when (e is InvalidOperationException or Win32Exception) { logger.ClaudeFailedToStart(e); }
        finally { turnGate.Release(); }
    }

    /// <summary>Shuts Claude down when no page has been open for a while.</summary>
    public void SleepIfIdle()
    {
        if (SinceLastVisit < IdleShutdown || !turnGate.Wait(0)) return;
        try { StopSession(); }
        finally { turnGate.Release(); }
    }

    void StartSession((string Model, bool AllowWrites) wanted)
    {
        StopSession();
        configuration = wanted;
        session = claude.Start(profile.WorkingFolder, profile.Arguments(wanted.Model, wanted.AllowWrites, sessionId));
    }

    void StopSession()
    {
        session?.Dispose();
        session = null;
    }

    static void Cancel(CancellationTokenSource? source)
    {
        try { source?.Cancel(); }
        catch (ObjectDisposedException) { /* that turn has already finished */ }
    }

    static (string? Type, string? SessionId) Parse(string line)
    {
        try
        {
            using var json = JsonDocument.Parse(line);
            return (StringProperty(json.RootElement, "type"), StringProperty(json.RootElement, "session_id"));
        }
        catch (JsonException) { return default; }

        static string? StringProperty(JsonElement element, string name) =>
            element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    static string ErrorResult(string message) => JsonSerializer.Serialize(new { type = "result", is_error = true, result = message });

    // turnGate is not disposed: a turn that is still finishing may release it after shutdown
    public void Dispose() => StopSession();
}
