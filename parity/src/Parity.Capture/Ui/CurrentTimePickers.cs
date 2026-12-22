using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Shows one fixed time in the date and time pickers that show the current time, for as long as a capture takes: the two
/// sides run at different times, so what such a picker shows always differs. Only what is drawn changes; the app is told
/// nothing and the picker gets its time back.
/// </summary>
internal sealed class CurrentTimePickers(TimeProvider time)
{
    /// <summary>What a picker shows instead of the current time: day, month, and 12 and 24 hour clocks look different in it.</summary>
    public static readonly DateTime Shown = new(2010, 11, 23, 15, 45, 0);

    private const string PickerClass = "SysDateTimePick32";
    private const int GdtValid = 0;
    private static readonly TimeSpan Rounding = TimeSpan.FromMinutes(1);

    /// <summary>
    /// Runs <paramref name="capture"/> while the pickers in <paramref name="window"/> whose time lies between
    /// <paramref name="appStart"/> (local time) and now show <see cref="Shown"/>. Any other time is the app's own and stays, as does one of a picker that does not allow the fixed time.
    /// </summary>
    public T Fix<T>(IntPtr window, DateTime appStart, Func<T> capture)
    {
        List<IntPtr> pickers = Find(window);
        if (pickers.Count == 0)
        {
            return capture();
        }

        _ = NativeMethods.GetWindowThreadProcessId(window, out int processId);
        using SafeProcessHandle process = NativeMethods.OpenProcess(NativeMethods.ProcessVmAccess, false, processId);
        IntPtr shared = process.IsInvalid
            ? IntPtr.Zero
            : NativeMethods.VirtualAllocEx(process, IntPtr.Zero, Marshal.SizeOf<NativeMethods.SystemTime>(), NativeMethods.MemCommitReserve, NativeMethods.PageReadWrite);
        if (shared == IntPtr.Zero)
        {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not reach the app's memory to read its date pickers.");
        }

        List<(IntPtr Picker, NativeMethods.SystemTime Original)> changed = [];
        try
        {
            foreach (IntPtr picker in pickers)
            {
                if (Read(process, shared, picker) is { } original && IsCurrent(original, appStart))
                {
                    if (TryWrite(process, shared, picker, NativeMethods.SystemTime.From(Shown)))
                    {
                        changed.Add((picker, original));
                    }
                }
            }

            return capture();
        }
        finally
        {
            // A picker that is gone needs nothing back, and the failure of the capture says why. What a picker shows is
            // not what the app holds, so nothing depends on it but the next capture, which sets it again.
            foreach ((IntPtr picker, NativeMethods.SystemTime original) in changed)
            {
                TryWrite(process, shared, picker, original);
            }

            NativeMethods.VirtualFreeEx(process, shared, 0, NativeMethods.MemRelease);
        }
    }

    private static List<IntPtr> Find(IntPtr window)
    {
        List<IntPtr> pickers = [];
        NativeMethods.EnumChildWindows(
            window,
            (child, _) =>
            {
                // Windows Forms puts the name of the system class inside the name of its own.
                if (NativeMethods.IsWindowVisible(child) && ClassName(child).Contains(PickerClass, StringComparison.OrdinalIgnoreCase))
                {
                    pickers.Add(child);
                }

                return true;
            },
            IntPtr.Zero);
        return pickers;
    }

    private static string ClassName(IntPtr window)
    {
        StringBuilder className = new(256);
        NativeMethods.GetClassName(window, className, className.Capacity);
        return className.ToString();
    }

    private bool IsCurrent(NativeMethods.SystemTime value, DateTime appStart)
    {
        DateTime shown = value.ToDateTime();
        return shown >= appStart - Rounding && shown <= time.GetLocalNow().DateTime + Rounding;
    }

    /// <summary>The time of a picker; null for one that is set to none.</summary>
    private static NativeMethods.SystemTime? Read(SafeProcessHandle process, IntPtr shared, IntPtr picker)
    {
        if (NativeMethods.SendMessage(picker, NativeMethods.DtmGetSystemTime, IntPtr.Zero, shared) != GdtValid)
        {
            return null;
        }

        if (!NativeMethods.ReadProcessMemory(process, shared, out NativeMethods.SystemTime value, Marshal.SizeOf<NativeMethods.SystemTime>(), out _))
        {
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Could not read the time of a date picker.");
        }

        return value;
    }

    /// <summary>Whether the picker took the time; one outside its range it does not.</summary>
    private static bool TryWrite(SafeProcessHandle process, IntPtr shared, IntPtr picker, NativeMethods.SystemTime value)
    {
        if (!NativeMethods.WriteProcessMemory(process, shared, ref value, Marshal.SizeOf<NativeMethods.SystemTime>(), out _)
            || NativeMethods.SendMessage(picker, NativeMethods.DtmSetSystemTime, new IntPtr(GdtValid), shared) == IntPtr.Zero)
        {
            return false;
        }

        NativeMethods.RedrawWindow(picker, IntPtr.Zero, IntPtr.Zero, NativeMethods.RdwInvalidate | NativeMethods.RdwUpdateNow);
        return true;
    }
}
