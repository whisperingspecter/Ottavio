using System.Runtime.InteropServices;

namespace Ottavio.Avvio;

/// <summary>Il programma non ha una finestra sua: gli errori di avvio si mostrano così.</summary>
static partial class Avviso
{
    const uint Errore = 0x10;
    public static void Mostra(string testo) => _ = MessageBoxW(0, testo, "Ottavio", Errore);

    [LibraryImport("user32.dll", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int MessageBoxW(nint finestra, string testo, string titolo, uint tipo);
}
