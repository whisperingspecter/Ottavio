using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;

namespace Ottavio.Claude;

sealed class ClaudeCode(ILogger<ClaudeCode> logger) : IClaude, IDisposable
{
    static readonly TimeSpan StatusTimeout = TimeSpan.FromSeconds(20);
    readonly SemaphoreSlim statusGate = new(1);
    ClaudeStatus? status;
    string? executable;

    /// <summary>Looks for claude.exe on the PATH, in the user's install folder and inside the Claude desktop app.</summary>
    public static string? Locate()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var onPath = (Environment.GetEnvironmentVariable("PATH") ?? "")
            .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(folder => Path.Combine(folder, "claude.exe"));
        return onPath.Append(Path.Combine(home, ".local", "bin", "claude.exe")).FirstOrDefault(File.Exists)
            ?? InsideDesktopApp(Path.Combine(localAppData, "Claude-Data"));
    }

    static string? InsideDesktopApp(string root) => !Directory.Exists(root) ? null : Directory
        .EnumerateDirectories(root)
        .Select(folder => Path.Combine(folder, "claude-code")).Where(Directory.Exists)
        .SelectMany(folder => Directory.EnumerateFiles(folder, "claude.exe", new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 3, IgnoreInaccessible = true }))
        .MaxBy(File.GetLastWriteTimeUtc);

    public async Task<ClaudeStatus> GetStatusAsync(bool refresh = false)
    {
        await statusGate.WaitAsync();
        try
        {
            if (status is not null && !refresh) return status;
            executable = Locate();
            return status = new ClaudeStatus(executable is not null, executable is not null && await IsLoggedInAsync(executable));
        }
        finally { statusGate.Release(); }
    }

    async Task<bool> IsLoggedInAsync(string exe)
    {
        try
        {
            using var process = Process.Start(Hidden(exe, ["auth", "status"]))!;
            process.StandardInput.Close();
            using var timeout = new CancellationTokenSource(StatusTimeout);
            using var json = JsonDocument.Parse(await process.StandardOutput.ReadToEndAsync(timeout.Token));
            return json.RootElement.TryGetProperty("loggedIn", out var value) && value.ValueKind == JsonValueKind.True;
        }
        catch (Exception e) when (e is JsonException or OperationCanceledException or InvalidOperationException or Win32Exception)
        {
            logger.ClaudeStatusUnreadable(e);
            return false;
        }
    }

    public IClaudeSession Start(string workingFolder, IReadOnlyList<string> arguments)
    {
        var info = Hidden(executable ?? throw new InvalidOperationException("Claude Code not found"), arguments);
        info.WorkingDirectory = workingFolder;
        var process = Process.Start(info) ?? throw new InvalidOperationException("Claude Code did not start");
        logger.ClaudeStarted(process.Id);
        return new Session(process);
    }

    static ProcessStartInfo Hidden(string exe, IReadOnlyList<string> arguments) => new(exe, arguments)
    {
        UseShellExecute = false,
        CreateNoWindow = true,
        RedirectStandardInput = true,
        RedirectStandardOutput = true,
        StandardOutputEncoding = Encoding.UTF8,
        StandardInputEncoding = new UTF8Encoding(false),
    };

    public void Dispose() => statusGate.Dispose();

    sealed class Session : IClaudeSession
    {
        readonly Process process;
        readonly Channel<string> lines = Channel.CreateUnbounded<string>(new() { SingleWriter = true });

        public Session(Process process)
        {
            this.process = process;
            _ = PumpOutputAsync();
        }

        public bool IsAlive => !lines.Reader.Completion.IsCompleted && !process.HasExited;
        public ChannelReader<string> Lines => lines.Reader;

        async Task PumpOutputAsync()
        {
            try { while (await process.StandardOutput.ReadLineAsync() is { } line) lines.Writer.TryWrite(line); }
            catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { /* process gone */ }
            finally { lines.Writer.TryComplete(); }
        }

        public async Task SendAsync(object message)
        {
            await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(message));
            await process.StandardInput.FlushAsync();
        }

        public void Dispose()
        {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
            catch (Exception e) when (e is InvalidOperationException or Win32Exception) { /* already exited */ }
            process.Dispose();
        }
    }
}
