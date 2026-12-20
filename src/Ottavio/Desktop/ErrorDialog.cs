using System.Runtime.InteropServices;

namespace Ottavio.Desktop;

/// <summary>The program has no window of its own, so startup errors are shown in a message box.</summary>
static partial class ErrorDialog
{
    const uint IconError = 0x10;

    public static void Show(string text) => _ = MessageBoxW(0, text, "Ottavio", IconError);

    [LibraryImport("user32.dll", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int MessageBoxW(nint owner, string text, string caption, uint type);
}
