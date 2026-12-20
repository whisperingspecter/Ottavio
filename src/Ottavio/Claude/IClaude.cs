using System.Threading.Channels;

namespace Ottavio.Claude;

/// <summary>Claude Code as the rest of the program sees it. Tests swap in a fake.</summary>
interface IClaude
{
    Task<ClaudeStatus> GetStatusAsync(bool refresh = false);
    IClaudeSession Start(string workingFolder, IReadOnlyList<string> arguments);
}

sealed record ClaudeStatus(bool Found, bool LoggedIn);

/// <summary>A long-lived process speaking stream-json: one JSON message per line, in both directions.</summary>
interface IClaudeSession : IDisposable
{
    bool IsAlive { get; }
    ChannelReader<string> Lines { get; }
    Task SendAsync(object message);
}
