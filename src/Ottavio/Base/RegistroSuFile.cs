namespace Ottavio.Base;

/// <summary>Registro minimo su file. Non ci finiscono mai domande, risposte o testi delle note.</summary>
sealed class RegistroSuFile(string file) : ILoggerProvider
{
    const long Massimo = 1_000_000;
    readonly Lock serratura = new();

    public ILogger CreateLogger(string categoria) => new Scrittore(this, categoria.Split('.')[^1]);
    public void Dispose() { }

    void Scrivi(string riga)
    {
        lock (serratura)
        {
            try
            {
                if (new FileInfo(file) is { Exists: true, Length: > Massimo }) File.Delete(file);
                File.AppendAllText(file, riga + Environment.NewLine);
            }
            catch (IOException) { /* il registro non deve mai fermare il programma */ }
        }
    }

    sealed class Scrittore(RegistroSuFile registro, string categoria) : ILogger
    {
        public IDisposable? BeginScope<T>(T stato) where T : notnull => null;
        public bool IsEnabled(LogLevel livello) => livello != LogLevel.None;
        public void Log<T>(LogLevel livello, EventId id, T stato, Exception? errore, Func<T, Exception?, string> formato) =>
            registro.Scrivi($"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {livello} {categoria}: {formato(stato, errore)}{(errore is null ? "" : $" | {errore.GetType().Name}: {errore.Message}")}");
    }
}
