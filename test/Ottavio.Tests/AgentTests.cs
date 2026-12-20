using Microsoft.Extensions.Logging.Abstractions;
using Ottavio.Claude;

namespace Ottavio.Tests;

[TestClass]
public sealed class AgentTests
{
    readonly FakeClaude claude = new();
    readonly FakeClock clock = new(new(2026, 5, 1, 9, 0, 0, TimeSpan.Zero));
    readonly Settings settings = new() { NotesFolder = Path.GetTempPath() };
    public TestContext TestContext { get; set; } = null!;
    CancellationToken Cancellation => TestContext.CancellationToken;

    Agent CreateAgent(Workspace workspace = Workspace.Notes) => new(new AgentProfile(workspace, settings), claude, clock, NullLogger<Agent>.Instance);

    async Task<List<string>> AskAsync(Agent agent, Question question)
    {
        var lines = new List<string>();
        await agent.AskAsync(question, line => { lines.Add(line); return Task.CompletedTask; }, Cancellation);
        return lines;
    }

    static string ValueAfter(FakeClaude.Session session, string argument) => session.Arguments[session.Arguments.ToList().IndexOf(argument) + 1];

    [TestMethod]
    public async Task TheProcessStaysAliveBetweenQuestions()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno"));
        var lines = await AskAsync(agent, new("due"));
        Assert.Contains("fatto", lines.Single());
        Assert.HasCount(1, claude.Started);
    }

    [TestMethod]
    public async Task ChangingModelRestartsAndResumesTheConversation()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno"));
        await AskAsync(agent, new("due", "opus"));
        Assert.HasCount(2, claude.Started);
        Assert.AreEqual("opus", ValueAfter(claude.Started[1], "--model"));
        Assert.AreEqual("s1", ValueAfter(claude.Started[1], "--resume"));
        Assert.IsFalse(claude.Started[0].IsAlive);
    }

    [TestMethod]
    public async Task AnUnknownModelNeverReachesTheCommandLine()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno", "sonnet --danger"));
        Assert.AreEqual("sonnet", ValueAfter(claude.Started[0], "--model"));
    }

    [TestMethod]
    public async Task ReadOnlyNotesHaveNoWriteToolsAndNoShell()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno"));
        var session = claude.Started.Single();
        Assert.AreEqual("Read,Glob,Grep,WebSearch,WebFetch", ValueAfter(session, "--tools"));
        Assert.AreEqual("dontAsk", ValueAfter(session, "--permission-mode"));
        Assert.Contains("--restricted", session.Arguments);
    }

    [TestMethod]
    public async Task AllowingWritesAddsOnlyEditAndWrite()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno", AllowWrites: true));
        Assert.AreEqual("Read,Glob,Grep,WebSearch,WebFetch,Edit,Write", ValueAfter(claude.Started.Single(), "--tools"));
    }

    [TestMethod]
    public async Task ANewQuestionInterruptsTheOneInProgress()
    {
        var firstArrived = new TaskCompletionSource();
        var interrupted = false;
        claude.OnMessage = (session, message) =>
        {
            if (message.Contains("prima", StringComparison.Ordinal)) firstArrived.SetResult();   // no answer until it is interrupted
            else if (message.Contains("interrupt", StringComparison.Ordinal)) { interrupted = true; session.Reply("""{"type":"result","result":"a metà"}"""); }
            else session.Reply("""{"type":"result","result":"seconda risposta"}""");
        };
        using var agent = CreateAgent();
        var first = AskAsync(agent, new("prima"));
        await firstArrived.Task.WaitAsync(Cancellation);
        var second = await AskAsync(agent, new("nuova"));
        Assert.Contains("seconda risposta", second.Single());   // nothing left over from the first one
        Assert.Contains(Agent.Interrupted, (await first).Single());
        Assert.IsTrue(interrupted);
        Assert.HasCount(1, claude.Started);
    }

    [TestMethod]
    public async Task AfterClaudeDiesTheNextQuestionStartsFresh()
    {
        claude.OnMessage = (session, _) => session.Die();
        using var agent = CreateAgent();
        Assert.Contains("is_error\":true", (await AskAsync(agent, new("uno"))).Single());
        claude.OnMessage = new FakeClaude().OnMessage;
        Assert.Contains("fatto", (await AskAsync(agent, new("due"))).Single());
        Assert.DoesNotContain("--resume", claude.Started[1].Arguments);
    }

    [TestMethod]
    public async Task WithoutLoginClaudeIsNotStarted()
    {
        claude.Status = new(true, false);
        using var agent = CreateAgent();
        Assert.Contains(Agent.NotLoggedIn, (await AskAsync(agent, new("uno"))).Single());
        await agent.WarmUpAsync();
        Assert.IsEmpty(claude.Started);
    }

    [TestMethod]
    public async Task ANewConversationDoesNotResumeTheOldOne()
    {
        using var agent = CreateAgent();
        await AskAsync(agent, new("uno"));
        await agent.StartNewConversationAsync();
        Assert.DoesNotContain("--resume", claude.Started.Last().Arguments);
        Assert.IsTrue(agent.IsReady);
    }

    [TestMethod]
    public async Task ClaudeSleepsWhenNoPageIsOpen()
    {
        using var agent = CreateAgent();
        agent.RecordVisit();
        await agent.WarmUpAsync();
        clock.Advance(TimeSpan.FromMinutes(19));
        agent.SleepIfIdle();
        Assert.IsTrue(agent.IsReady);
        clock.Advance(TimeSpan.FromMinutes(2));
        agent.SleepIfIdle();
        Assert.IsFalse(agent.IsReady);
    }

    [TestMethod]
    public void EachWorkspaceGetsItsFullInstructions()
    {
        Assert.Contains("calcolatrice", SystemPrompt(Workspace.Notes));
        Assert.Contains("ask for confirmation", SystemPrompt(Workspace.Pc));
        Assert.Contains("always answer in Italian", SystemPrompt(Workspace.Pc));

        string SystemPrompt(Workspace workspace) =>
            ValueAfter((FakeClaude.Session)claude.Start("", new AgentProfile(workspace, settings).Arguments("sonnet", false, null)), "--append-system-prompt");
    }
}
