using Ottavio.Base;

namespace Ottavio.Claude;

/// <summary>I due agenti, più il controllo che li spegne quando nessuno li usa.</summary>
sealed class Agenti(Impostazioni impostazioni, IClaude claude, TimeProvider orologio, ILogger<Agente> registro) : BackgroundService
{
    readonly Agente note = new(new Mestiere(Ambito.Note, impostazioni), claude, orologio, registro);
    readonly Agente pc = new(new Mestiere(Ambito.Pc, impostazioni), claude, orologio, registro);

    public Agente this[Ambito ambito] => ambito == Ambito.Pc ? pc : note;

    protected override async Task ExecuteAsync(CancellationToken fine)
    {
        using var ogniMinuto = new PeriodicTimer(TimeSpan.FromMinutes(1), orologio);
        while (await ogniMinuto.WaitForNextTickAsync(fine)) { note.RiposaSeInattivo(); pc.RiposaSeInattivo(); }
    }

    public override void Dispose()
    {
        note.Dispose();
        pc.Dispose();
        base.Dispose();
    }
}
