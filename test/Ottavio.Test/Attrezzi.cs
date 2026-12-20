using System.Threading.Channels;
using Ottavio.Claude;

[assembly: Parallelize(Scope = ExecutionScope.ClassLevel)]

namespace Ottavio.Test;

/// <summary>Cartella temporanea che si cancella da sola.</summary>
sealed class CartellaDiProva : IDisposable
{
    public string Percorso { get; } = Directory.CreateTempSubdirectory("ottavio-").FullName;

    public CartellaDiProva Scrivi(string relativo, string testo)
    {
        var file = Path.Combine(Percorso, relativo);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, testo);
        return this;
    }

    public void Dispose()
    {
        try { Directory.Delete(Percorso, recursive: true); }
        catch (IOException) { /* il registro può essere ancora aperto */ }
    }
}

sealed class OrologioFermo(DateTimeOffset ora) : TimeProvider
{
    DateTimeOffset adesso = ora;
    public void Avanza(TimeSpan quanto) => adesso += quanto;
    public override DateTimeOffset GetUtcNow() => adesso;
    public override long GetTimestamp() => adesso.Ticks;
    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}

/// <summary>Claude finto: risponde con le righe preparate dal test e annota quello che riceve.</summary>
sealed class ClaudeFinto : IClaude
{
    public StatoClaude Stato { get; set; } = new(true, true);
    public List<Processo> Accesi { get; } = [];
    public Action<Processo, string> Reazione { get; set; } = (p, _) => p.Rispondi("""{"type":"result","result":"fatto","session_id":"s1"}""");

    public Task<StatoClaude> StatoAsync(bool ricontrolla) => Task.FromResult(Stato);

    public ISessioneClaude Avvia(string cartella, IReadOnlyList<string> argomenti)
    {
        var processo = new Processo(this, cartella, argomenti);
        Accesi.Add(processo);
        return processo;
    }

    public sealed class Processo(ClaudeFinto finto, string cartella, IReadOnlyList<string> argomenti) : ISessioneClaude
    {
        readonly Channel<string> righe = Channel.CreateUnbounded<string>();
        public string Cartella => cartella;
        public IReadOnlyList<string> Argomenti => argomenti;
        public bool Attiva { get; private set; } = true;
        public ChannelReader<string> Righe => righe.Reader;
        public void Rispondi(string riga) => righe.Writer.TryWrite(riga);
        public void Muori() { Attiva = false; righe.Writer.TryComplete(); }
        public void Dispose() => Muori();

        public Task InviaAsync(object messaggio)
        {
            finto.Reazione(this, System.Text.Json.JsonSerializer.Serialize(messaggio));
            return Task.CompletedTask;
        }
    }
}
