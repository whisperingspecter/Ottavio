using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Windows.Networking.Connectivity;

namespace Ottavio.Machine;

sealed record Disk(string Name, int UsedPercent, long FreeGB);

sealed record PcStatus(string Name, string Windows, int Cpu, int Ram, double RamGB, IReadOnlyList<Disk> Disks,
    int? Battery, bool Charging, string Uptime, string Network, int Processes);

/// <summary>Processor, memory, disks, battery and network, read straight from Windows.</summary>
sealed partial class SystemMonitor
{
    readonly Lock gate = new();
    (ulong Idle, ulong Total) previous = CpuTimes();   // CPU usage is measured between two readings: the first is here

    public PcStatus Read()
    {
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        GlobalMemoryStatusEx(ref memory);
        GetSystemPowerStatus(out var power);
        var uptime = TimeSpan.FromMilliseconds(Environment.TickCount64);
        return new PcStatus(
            Environment.MachineName, WindowsName(), CpuUsage(), (int)memory.Load, Math.Round(memory.TotalPhysical / Math.Pow(1024, 3), 1), Disks(),
            power.BatteryPercent <= 100 ? power.BatteryPercent : null, power.AcLine == 1,
            $"{uptime.Days}g {uptime.Hours}h {uptime.Minutes}m", NetworkName(), Process.GetProcesses().Length);
    }

    /// <summary>Average CPU usage since the previous reading.</summary>
    int CpuUsage()
    {
        lock (gate)
        {
            var now = CpuTimes();
            var total = now.Total - previous.Total;
            var idle = now.Idle - previous.Idle;
            previous = now;
            return total == 0 ? 0 : (int)Math.Clamp(100 - 100.0 * idle / total, 0, 100);
        }
    }

    static (ulong Idle, ulong Total) CpuTimes() => GetSystemTimes(out var idle, out var kernel, out var user) ? (idle, kernel + user) : (0, 0);

    static List<Disk> Disks() => [.. DriveInfo.GetDrives()
        .Where(d => d is { DriveType: DriveType.Fixed, IsReady: true, TotalSize: > 0 })
        .Select(d => new Disk(d.Name.TrimEnd('\\'), (int)Math.Round(100 - 100.0 * d.AvailableFreeSpace / d.TotalSize), d.AvailableFreeSpace >> 30))];

    static string NetworkName()
    {
        try { return NetworkInformation.GetInternetConnectionProfile()?.ProfileName ?? "non connesso"; }
        catch (COMException) { return "sconosciuta"; }
    }

    static string WindowsName()
    {
        using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
        var name = key?.GetValue("ProductName") as string ?? "Windows";
        // Windows 11 still calls itself Windows 10 in the registry
        return Environment.OSVersion.Version.Build >= 22000 ? name.Replace("Windows 10", "Windows 11", StringComparison.Ordinal) : name;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus
    {
        public uint Length, Load;
        public ulong TotalPhysical, AvailablePhysical, TotalPageFile, AvailablePageFile, TotalVirtual, AvailableVirtual, AvailableExtendedVirtual;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PowerStatus { public byte AcLine, BatteryFlag, BatteryPercent, SystemStatus; public int BatteryLifeSeconds, BatteryFullLifeSeconds; }

    [LibraryImport("kernel32.dll")][return: MarshalAs(UnmanagedType.Bool)] private static partial bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [LibraryImport("kernel32.dll")][return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetSystemPowerStatus(out PowerStatus status);
    [LibraryImport("kernel32.dll")][return: MarshalAs(UnmanagedType.Bool)] private static partial bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);
}
