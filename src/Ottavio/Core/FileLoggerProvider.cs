namespace Ottavio.Core;

/// <summary>A minimal file logger. Questions, answers and note contents are never logged.</summary>
sealed class FileLoggerProvider(string file) : ILoggerProvider
{
    const long MaxBytes = 1_000_000;
    readonly Lock gate = new();

    public ILogger CreateLogger(string categoryName) => new FileLogger(this, categoryName.Split('.')[^1]);
    public void Dispose() { }

    void Append(string line)
    {
        lock (gate)
        {
            try
            {
                if (new FileInfo(file) is { Exists: true, Length: > MaxBytes }) File.Delete(file);
                File.AppendAllText(file, line + Environment.NewLine);
            }
            catch (IOException) { /* logging must never stop the program */ }
        }
    }

    sealed class FileLogger(FileLoggerProvider provider, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            provider.Append($"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {logLevel} {category}: {formatter(state, exception)}{(exception is null ? "" : $" | {exception.GetType().Name}: {exception.Message}")}");
    }
}
