using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;

namespace Ottavio.Claude;

sealed class ClaudeCode(ILogger<ClaudeCode> registro) : IClaude, IDisposable
{
    readonly SemaphoreSlim controllo = new(1);
    StatoClaude? stato;
    string? programma;

    /// <summary>Cerca claude.exe nel PATH, nell'installazione dell'utente e dentro l'app Claude.</summary>
    public static string? Trova()
    {
        var utente = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var locale = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var nelPath = (Environment.GetEnvironmentVariable("PATH") ?? "")
            .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(c => Path.Combine(c, "claude.exe"));
        return nelPath.Append(Path.Combine(utente, ".local", "bin", "claude.exe")).FirstOrDefault(File.Exists)
            ?? NellApp(Path.Combine(locale, "Claude-Data"));
    }

    static string? NellApp(string radice) => !Directory.Exists(radice) ? null : Directory
        .EnumerateDirectories(radice)
        .Select(c => Path.Combine(c, "claude-code")).Where(Directory.Exists)
        .SelectMany(c => Directory.EnumerateFiles(c, "claude.exe", new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 3, IgnoreInaccessible = true }))
        .MaxBy(File.GetLastWriteTimeUtc);

    public async Task<StatoClaude> StatoAsync(bool ricontrolla = false)
    {
        await controllo.WaitAsync();
        try
        {
            if (stato is not null && !ricontrolla) return stato;
            programma = Trova();
            return stato = new StatoClaude(programma is not null, programma is not null && await CollegatoAsync(programma));
        }
        finally { controllo.Release(); }
    }

    async Task<bool> CollegatoAsync(string exe)
    {
        try
        {
            using var p = Process.Start(Nascosto(exe, ["auth", "status"]))!;
            p.StandardInput.Close();
            using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            using var json = JsonDocument.Parse(await p.StandardOutput.ReadToEndAsync(limite.Token));
            return json.RootElement.TryGetProperty("loggedIn", out var v) && v.ValueKind == JsonValueKind.True;
        }
        catch (Exception e) when (e is JsonException or OperationCanceledException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            registro.StatoClaudeIlleggibile(e);
            return false;
        }
    }

    public ISessioneClaude Avvia(string cartella, IReadOnlyList<string> argomenti)
    {
        var info = Nascosto(programma ?? throw new InvalidOperationException("Claude Code non trovato"), argomenti);
        info.WorkingDirectory = cartella;
        var processo = Process.Start(info) ?? throw new InvalidOperationException("Claude Code non parte");
        registro.ClaudeAcceso(processo.Id);
        return new Sessione(processo);
    }

    static ProcessStartInfo Nascosto(string exe, IReadOnlyList<string> argomenti) => new(exe, argomenti)
    {
        UseShellExecute = false,
        CreateNoWindow = true,
        RedirectStandardInput = true,
        RedirectStandardOutput = true,
        StandardOutputEncoding = Encoding.UTF8,
        StandardInputEncoding = new UTF8Encoding(false),
    };

    public void Dispose() => controllo.Dispose();

    sealed class Sessione : ISessioneClaude
    {
        readonly Process processo;
        readonly Channel<string> righe = Channel.CreateUnbounded<string>(new() { SingleWriter = true });

        public Sessione(Process processo)
        {
            this.processo = processo;
            _ = LeggiAsync();
        }

        public bool Attiva => !righe.Reader.Completion.IsCompleted && !processo.HasExited;
        public ChannelReader<string> Righe => righe.Reader;

        async Task LeggiAsync()
        {
            try { while (await processo.StandardOutput.ReadLineAsync() is { } riga) righe.Writer.TryWrite(riga); }
            catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { /* processo chiuso */ }
            finally { righe.Writer.TryComplete(); }
        }

        public async Task InviaAsync(object messaggio)
        {
            await processo.StandardInput.WriteLineAsync(JsonSerializer.Serialize(messaggio));
            await processo.StandardInput.FlushAsync();
        }

        public void Dispose()
        {
            try { if (!processo.HasExited) processo.Kill(entireProcessTree: true); }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { /* già chiuso */ }
            processo.Dispose();
        }
    }
}
