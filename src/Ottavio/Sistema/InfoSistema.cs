using System.Runtime.InteropServices;
using Microsoft.Win32;
using Windows.Networking.Connectivity;

namespace Ottavio.Sistema;

sealed record Disco(string Nome, int Usato, long LiberoGB);

sealed record StatoPc(string Nome, string Windows, int Cpu, int Ram, double RamGB, IReadOnlyList<Disco> Dischi,
    int? Batteria, bool InCarica, string AccesoDa, string Rete, int Processi);

/// <summary>Processore, memoria, dischi, batteria e rete, letti direttamente da Windows.</summary>
sealed partial class InfoSistema
{
    readonly Lock serratura = new();
    (ulong Fermo, ulong Totale) prima = Tempi();

    public StatoPc Leggi()
    {
        var memoria = new Memoria { Lunghezza = (uint)Marshal.SizeOf<Memoria>() };
        GlobalMemoryStatusEx(ref memoria);
        GetSystemPowerStatus(out var corrente);
        var acceso = TimeSpan.FromMilliseconds(Environment.TickCount64);
        return new StatoPc(
            Environment.MachineName, NomeWindows(), Cpu(), (int)memoria.Uso, Math.Round(memoria.Totale / Math.Pow(1024, 3), 1), Dischi(),
            corrente.Percentuale <= 100 ? corrente.Percentuale : null, corrente.Rete == 1,
            $"{acceso.Days}g {acceso.Hours}h {acceso.Minutes}m", Rete(), System.Diagnostics.Process.GetProcesses().Length);
    }

    /// <summary>Uso medio del processore dall'ultima lettura.</summary>
    int Cpu()
    {
        lock (serratura)
        {
            var ora = Tempi();
            var totale = ora.Totale - prima.Totale;
            var fermo = ora.Fermo - prima.Fermo;
            prima = ora;
            return totale == 0 ? 0 : (int)Math.Clamp(100 - 100.0 * fermo / totale, 0, 100);
        }
    }

    static (ulong Fermo, ulong Totale) Tempi() => GetSystemTimes(out var fermo, out var nucleo, out var utente) ? (fermo, nucleo + utente) : (0, 0);

    static List<Disco> Dischi() => [.. DriveInfo.GetDrives()
        .Where(d => d is { DriveType: DriveType.Fixed, IsReady: true, TotalSize: > 0 })
        .Select(d => new Disco(d.Name.TrimEnd('\\'), (int)Math.Round(100 - 100.0 * d.AvailableFreeSpace / d.TotalSize), d.AvailableFreeSpace >> 30))];

    static string Rete()
    {
        try { return NetworkInformation.GetInternetConnectionProfile()?.ProfileName ?? "non connesso"; }
        catch (COMException) { return "sconosciuta"; }
    }

    static string NomeWindows()
    {
        using var chiave = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
        var nome = chiave?.GetValue("ProductName") as string ?? "Windows";
        // Windows 11 nel registro si presenta ancora come 10
        return Environment.OSVersion.Version.Build >= 22000 ? nome.Replace("Windows 10", "Windows 11") : nome;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Memoria
    {
        public uint Lunghezza, Uso;
        public ulong Totale, Libera, PaginazioneTotale, PaginazioneLibera, VirtualeTotale, VirtualeLibera, Estesa;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Corrente { public byte Rete, Batteria, Percentuale, Risparmio; public int Secondi, SecondiPieni; }

    [LibraryImport("kernel32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool GlobalMemoryStatusEx(ref Memoria m);
    [LibraryImport("kernel32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetSystemPowerStatus(out Corrente c);
    [LibraryImport("kernel32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetSystemTimes(out ulong fermo, out ulong nucleo, out ulong utente);
}
