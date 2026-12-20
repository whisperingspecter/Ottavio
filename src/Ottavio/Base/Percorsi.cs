namespace Ottavio.Base;

/// <summary>Dove stanno i file personali: sempre fuori dalla cartella del programma.</summary>
sealed class Percorsi
{
    public Percorsi(string dati)
    {
        Dati = Path.GetFullPath(dati);
        Directory.CreateDirectory(Dati);
    }

    public string Dati { get; }
    public string Impostazioni => Path.Combine(Dati, "impostazioni.json");
    public string ChiaviVoce => Path.Combine(Dati, "voci.json");
    public string Registro => Path.Combine(Dati, "registro.log");
    public string ProfiloEdge => Path.Combine(Dati, "Edge");
    public string Codice(Ambito ambito) => Path.Combine(Dati, $"codice-{ambito.Nome()}.txt");

    /// <summary>OTTAVIO_DATI permette di provarlo senza toccare i dati veri.</summary>
    public static Percorsi DiQuestoUtente() => new(
        Environment.GetEnvironmentVariable("OTTAVIO_DATI") is { Length: > 0 } scelta
            ? scelta
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ottavio"));
}
