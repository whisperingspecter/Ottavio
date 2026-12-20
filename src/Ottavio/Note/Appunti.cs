using Ottavio.Base;

namespace Ottavio.Note;

/// <summary>Salva in inbox/ gli appunti dettati.</summary>
sealed class Appunti(Impostazioni impostazioni, TimeProvider orologio)
{
    const int Massimo = 4000;
    static readonly char[] NonNeiNomi = [.. Path.GetInvalidFileNameChars(), '#', '[', ']'];

    public string Salva(string testo)
    {
        testo = testo.Trim();
        if (testo.Length > Massimo) testo = testo[..Massimo];
        var adesso = orologio.GetLocalNow();
        var titolo = string.Join(' ', string.Join(' ', testo.Split(NonNeiNomi))
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Take(6)).TrimEnd('.');
        if (titolo.Length > 80) titolo = titolo[..80];

        var cartella = Directory.CreateDirectory(Path.Combine(impostazioni.CartellaNote(), "inbox")).FullName;
        var contenuto = $"---\ntipo: inbox\ndata: {adesso:yyyy-MM-dd}\nfonte: ottavio\n---\n# {titolo}\n\n{testo}\n";
        for (var copia = 1; ; copia++)
        {
            var nome = $"{adesso:yyyy-MM-dd HHmm} {titolo}{(copia > 1 ? $" ({copia})" : "")}.md";
            try
            {
                using var file = new StreamWriter(new FileStream(Path.Combine(cartella, nome), FileMode.CreateNew));
                file.Write(contenuto);
                return nome;
            }
            catch (IOException) when (File.Exists(Path.Combine(cartella, nome))) { /* nome già usato: provo il successivo */ }
        }
    }
}
