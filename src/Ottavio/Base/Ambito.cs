namespace Ottavio.Base;

/// <summary>I due mestieri di Ottavio, ognuno con la sua pagina, i suoi permessi e il suo codice di accesso.</summary>
enum Ambito { Note, Pc }

static class NomiAmbito
{
    public static string Nome(this Ambito a) => a == Ambito.Pc ? "pc" : "note";
}
