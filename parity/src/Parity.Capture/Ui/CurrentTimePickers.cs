using System.Runtime.InteropServices;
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
        List<IntPtr> pickers = ChildWindows.VisibleOf(window, PickerClass);
        if (pickers.Count == 0)
        {
            return capture();
        }

        using AppMemory memory = new(window, Marshal.SizeOf<NativeMethods.SystemTime>());
        List<(IntPtr Picker, NativeMethods.SystemTime Original)> changed = [];
        try
        {
            foreach (IntPtr picker in pickers)
            {
                if (Read(memory, picker) is { } original
                    && IsCurrent(original, appStart)
                    && TryWrite(memory, picker, NativeMethods.SystemTime.From(Shown)))
                {
                    changed.Add((picker, original));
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
                TryWrite(memory, picker, original);
            }
        }
    }

    private bool IsCurrent(NativeMethods.SystemTime value, DateTime appStart)
    {
        DateTime shown = value.ToDateTime();
        return shown >= appStart - Rounding && shown <= time.GetLocalNow().DateTime + Rounding;
    }

    /// <summary>The time of a picker; null for one that is set to none.</summary>
    private static NativeMethods.SystemTime? Read(AppMemory memory, IntPtr picker) =>
        NativeMethods.SendMessage(picker, NativeMethods.DtmGetSystemTime, IntPtr.Zero, memory.Address) == GdtValid
            ? memory.Read<NativeMethods.SystemTime>()
            : null;

    /// <summary>Whether the picker took the time; one outside its range it does not.</summary>
    private static bool TryWrite(AppMemory memory, IntPtr picker, NativeMethods.SystemTime value)
    {
        if (!memory.TryWrite(value)
            || NativeMethods.SendMessage(picker, NativeMethods.DtmSetSystemTime, new IntPtr(GdtValid), memory.Address) == IntPtr.Zero)
        {
            return false;
        }

        NativeMethods.RedrawWindow(picker, IntPtr.Zero, IntPtr.Zero, NativeMethods.RdwInvalidate | NativeMethods.RdwUpdateNow);
        return true;
    }
}
