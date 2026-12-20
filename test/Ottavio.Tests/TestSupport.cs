using System.Text.Json;
using System.Threading.Channels;
using Ottavio.Claude;

[assembly: Parallelize(Scope = ExecutionScope.ClassLevel)]

namespace Ottavio.Tests;

/// <summary>A temporary folder that deletes itself.</summary>
sealed class TempFolder : IDisposable
{
    public string Path { get; } = Directory.CreateTempSubdirectory("ottavio-").FullName;

    public TempFolder Write(string relativePath, string text)
    {
        var file = System.IO.Path.Combine(Path, relativePath);
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(file)!);
        File.WriteAllText(file, text);
        return this;
    }

    public void Dispose()
    {
        try { Directory.Delete(Path, recursive: true); }
        catch (IOException) { /* the log file may still be open */ }
    }
}

sealed class FakeClock(DateTimeOffset start) : TimeProvider
{
    DateTimeOffset now = start;
    public void Advance(TimeSpan by) => now += by;
    public override DateTimeOffset GetUtcNow() => now;
    public override long GetTimestamp() => now.Ticks;
    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}

/// <summary>A fake Claude: answers with the lines the test prepares and records what it receives.</summary>
sealed class FakeClaude : IClaude
{
    public ClaudeStatus Status { get; set; } = new(true, true);
    public List<Session> Started { get; } = [];
    public Action<Session, string> OnMessage { get; set; } = (s, _) => s.Reply("""{"type":"result","result":"fatto","session_id":"s1"}""");

    public Task<ClaudeStatus> GetStatusAsync(bool refresh) => Task.FromResult(Status);

    public IClaudeSession Start(string workingFolder, IReadOnlyList<string> arguments)
    {
        var session = new Session(this, workingFolder, arguments);
        Started.Add(session);
        return session;
    }

    public sealed class Session(FakeClaude owner, string workingFolder, IReadOnlyList<string> arguments) : IClaudeSession
    {
        readonly Channel<string> lines = Channel.CreateUnbounded<string>();
        public string WorkingFolder => workingFolder;
        public IReadOnlyList<string> Arguments => arguments;
        public bool IsAlive { get; private set; } = true;
        public ChannelReader<string> Lines => lines.Reader;
        public void Reply(string line) => lines.Writer.TryWrite(line);
        public void Die() { IsAlive = false; lines.Writer.TryComplete(); }
        public void Dispose() => Die();

        public Task SendAsync(object message)
        {
            owner.OnMessage(this, JsonSerializer.Serialize(message));
            return Task.CompletedTask;
        }
    }
}
