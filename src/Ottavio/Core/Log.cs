namespace Ottavio.Core;

/// <summary>
/// Every log message in one place. The .NET source generator turns them into code
/// that allocates nothing when the level is disabled.
/// </summary>
static partial class Log
{
    [LoggerMessage(LogLevel.Information, "Claude started, process {ProcessId}")]
    public static partial void ClaudeStarted(this ILogger logger, int processId);

    [LoggerMessage(LogLevel.Warning, "Claude failed to start")]
    public static partial void ClaudeFailedToStart(this ILogger logger, Exception exception);

    [LoggerMessage(LogLevel.Warning, "Claude exited in the middle of an answer")]
    public static partial void ClaudeExitedMidAnswer(this ILogger logger);

    [LoggerMessage(LogLevel.Warning, "Could not read the Claude login status")]
    public static partial void ClaudeStatusUnreadable(this ILogger logger, Exception exception);

    [LoggerMessage(LogLevel.Warning, "voices.json is not readable")]
    public static partial void SpeechKeysUnreadable(this ILogger logger);

    [LoggerMessage(LogLevel.Warning, "{Service} answered {StatusCode}")]
    public static partial void SpeechServiceRejected(this ILogger logger, string service, int statusCode);

    [LoggerMessage(LogLevel.Warning, "Speech service unreachable: {Error}")]
    public static partial void SpeechServiceUnreachable(this ILogger logger, string error);
}
