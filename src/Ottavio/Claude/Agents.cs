namespace Ottavio.Claude;

/// <summary>The two agents, plus the background loop that shuts them down when nobody uses them.</summary>
sealed class Agents(Settings settings, IClaude claude, TimeProvider clock, ILogger<Agent> logger) : BackgroundService
{
    readonly Agent notes = new(new AgentProfile(Workspace.Notes, settings), claude, clock, logger);
    readonly Agent pc = new(new AgentProfile(Workspace.Pc, settings), claude, clock, logger);

    public Agent this[Workspace workspace] => workspace == Workspace.Pc ? pc : notes;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var everyMinute = new PeriodicTimer(TimeSpan.FromMinutes(1), clock);
        while (await everyMinute.WaitForNextTickAsync(stoppingToken))
        {
            notes.SleepIfIdle();
            pc.SleepIfIdle();
        }
    }

    public override void Dispose()
    {
        notes.Dispose();
        pc.Dispose();
        base.Dispose();
    }
}
