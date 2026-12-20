using System.Globalization;
using Ottavio.Base;

namespace Ottavio.Note;

/// <summary>Legge le note e ne ricava la mappa. Il risultato resta in memoria: sul disco non si scrive niente.</summary>
sealed class CostruttoreMappa(Impostazioni impostazioni)
{
    public const string Radice = "Radice";
    static readonly string[] Escluse = ["src", "node_modules"];
    static readonly StringComparer SenzaMaiuscole = StringComparer.OrdinalIgnoreCase;

    public Mappa Costruisci()
    {
        var vault = impostazioni.CartellaNote();
        var testi = new Dictionary<string, TestoNota>(SenzaMaiuscole);
        var nodi = new List<Nodo>();
        foreach (var file in FileDelleNote(vault))
        {
            var id = Path.GetRelativePath(vault, file).Replace('\\', '/');
            var testo = new TestoNota(File.ReadAllText(file));
            testi[id] = testo;
            nodi.Add(NodoNota(id, testo, file));
        }

        var archi = new HashSet<Arco>();
        Collega(nodi, testi, archi);
        AggiungiCartelle(nodi, archi);
        return new Mappa(Path.GetFileName(vault), Minuto(DateTime.Now), nodi, [.. archi]);
    }

    static IEnumerable<string> FileDelleNote(string vault) => Directory
        .EnumerateFiles(vault, "*.md", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true })
        .Where(f => !Path.GetRelativePath(vault, f).Split('\\').Any(p => p.StartsWith('.') || Escluse.Contains(p)))
        .Order(StringComparer.OrdinalIgnoreCase);

    Nodo NodoNota(string id, TestoNota testo, string file)
    {
        var parti = id.Split('/');
        var settore = Settore(parti[..^1]);
        var nome = Path.GetFileNameWithoutExtension(file);
        return new Nodo
        {
            Id = id,
            Titolo = Genere(nome, settore) is "diario" or "sistema" && parti.Length > 1 ? $"{nome} · {parti[^2]}" : nome,
            Percorso = id,
            Settore = settore,
            Cartella = string.Join('/', parti[..^1]),
            Genere = Genere(nome, settore),
            Tipo = testo.Tipo,
            Etichette = testo.Etichette,
            Parole = testo.Parole,
            Creata = testo.Data is { Length: > 0 } data ? data + "T00:00" : Minuto(File.GetCreationTime(file)),
            Modificata = Minuto(File.GetLastWriteTime(file)),
            Anteprima = testo.Anteprima,
        };
    }

    string Settore(string[] cartelle) => cartelle switch
    {
        [] => Radice,
        [var prima, var seconda, ..] when impostazioni.CartelleConSettori.Contains(prima) => $"{prima}/{seconda}",
        [var prima, ..] => prima,
    };

    static string Genere(string nome, string settore) => nome switch
    {
        "INDICE" when settore == Radice => "home",
        "DIARIO" or "RIPRESA" => "diario",
        "CLAUDE" or "ERRORI" or "DA-FARE" => "sistema",
        _ => settore == "modelli" ? "modello" : "nota",
    };

    static void Collega(List<Nodo> nodi, Dictionary<string, TestoNota> testi, HashSet<Arco> archi)
    {
        var percorsi = nodi.ToDictionary(n => n.Id, n => n.Id, SenzaMaiuscole);
        var nomi = nodi.GroupBy(n => Path.GetFileNameWithoutExtension(n.Id), SenzaMaiuscole).ToDictionary(g => g.Key, g => g.First().Id, SenzaMaiuscole);

        foreach (var nodo in nodi)
        {
            var citate = testi[nodo.Id].CollegamentiMarkdown
                .Select(l => percorsi.GetValueOrDefault(Unisci(nodo.Cartella, l)) ?? percorsi.GetValueOrDefault(Unisci("", l)))
                .Concat(testi[nodo.Id].CollegamentiWiki.Select(w =>
                {
                    var nome = w.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ? w[..^3] : w;
                    return percorsi.GetValueOrDefault(nome + ".md") ?? nomi.GetValueOrDefault(nome.Split('/')[^1]);
                }));
            foreach (var citata in citate)
                if (citata is not null && citata != nodo.Id) archi.Add(new Arco(nodo.Id, citata, "link"));
        }
    }

    /// <summary>Risolve "../orto/piano.md" rispetto a una cartella; vuoto se esce dal vault.</summary>
    static string Unisci(string cartella, string relativo)
    {
        var parti = new List<string>(cartella.Split('/', StringSplitOptions.RemoveEmptyEntries));
        foreach (var p in relativo.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            if (p == ".") continue;
            if (p != "..") { parti.Add(p); continue; }
            if (parti.Count == 0) return "";
            parti.RemoveAt(parti.Count - 1);
        }
        return string.Join('/', parti);
    }

    void AggiungiCartelle(List<Nodo> nodi, HashSet<Arco> archi)
    {
        var indice = nodi.Find(n => n.Genere == "home")?.Id;
        var cartelle = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var nodo in nodi.Where(n => n.Cartella.Length > 0))
        {
            archi.Add(new Arco(nodo.Id, IdCartella(nodo.Cartella), "struttura"));
            for (var c = nodo.Cartella; c.Length > 0; c = Madre(c)) cartelle.Add(c);
        }
        foreach (var c in cartelle)
        {
            var parti = c.Split('/');
            nodi.Add(new Nodo
            {
                Id = IdCartella(c),
                Titolo = parti[^1],
                Percorso = c,
                Cartella = c,
                Genere = "cartella",
                Settore = Settore(parti),
                Livello = parti.Length,
            });
            var sopra = Madre(c) is { Length: > 0 } madre ? IdCartella(madre) : indice;
            if (sopra is not null) archi.Add(new Arco(IdCartella(c), sopra, "struttura"));
        }
    }

    static string IdCartella(string percorso) => "dir:" + percorso;
    static string Madre(string c) => c.LastIndexOf('/') is >= 0 and var i ? c[..i] : "";
    static string Minuto(DateTime d) => d.ToString("yyyy-MM-ddTHH:mm", CultureInfo.InvariantCulture);
}
