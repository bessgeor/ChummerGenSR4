using System.ComponentModel;
using System.Runtime.InteropServices;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Hides the blinking text cursor of a window while it is captured. Windows tells whether an app shows its cursor, but
/// not whether the cursor is in the lit half of its blink, so nobody can wait for it to appear: a cursor that is not
/// hidden is in one capture and missing in another, a difference of a few pixels.
/// </summary>
internal sealed class TextCursor
{
    /// <summary>Runs <paramref name="capture"/> while the cursor of the window's thread is hidden, and shows it again afterwards, also when that fails.</summary>
    public T Hidden<T>(IntPtr window, Func<T> capture)
    {
        IntPtr owner = Hide(window);
        try
        {
            return capture();
        }
        finally
        {
            Show(owner);
        }
    }

    /// <summary>The window whose text cursor was hidden; <see cref="IntPtr.Zero"/> when the thread has none.</summary>
    private static IntPtr Hide(IntPtr window)
    {
        IntPtr owner = Owner(window);
        while (owner != IntPtr.Zero)
        {
            int error = 0;
            if (AttachedTo(owner, () => NativeMethods.HideCaret(owner), ref error))
            {
                return owner;
            }

            // The focus can move on by itself between the two calls, and the cursor goes with it.
            IntPtr now = Owner(window);
            if (now == owner)
            {
                throw new Win32Exception(error, $"Could not hide the text cursor of window {owner}.");
            }

            owner = now;
        }

        return IntPtr.Zero;
    }

    /// <summary>Does nothing when the cursor has gone in the meantime: a new one is not hidden.</summary>
    private static void Show(IntPtr owner)
    {
        if (owner != IntPtr.Zero)
        {
            int error = 0;
            AttachedTo(owner, () => NativeMethods.ShowCaret(owner), ref error);
        }
    }

    private static IntPtr Owner(IntPtr window)
    {
        NativeMethods.GuiThreadInfo info = new() { Size = Marshal.SizeOf<NativeMethods.GuiThreadInfo>() };
        uint thread = NativeMethods.GetWindowThreadProcessId(window, out _);
        return NativeMethods.GetGUIThreadInfo(thread, ref info) ? info.Caret : IntPtr.Zero;
    }

    /// <summary>Only a thread that shares the input of the cursor's owner may hide or show the cursor.</summary>
    private static bool AttachedTo(IntPtr owner, Func<bool> call, ref int error)
    {
        uint target = NativeMethods.GetWindowThreadProcessId(owner, out _);
        uint source = NativeMethods.GetCurrentThreadId();
        bool attached = source != target && NativeMethods.AttachThreadInput(source, target, true);
        try
        {
            bool done = call();
            error = done ? 0 : Marshal.GetLastWin32Error();
            return done;
        }
        finally
        {
            if (attached)
            {
                NativeMethods.AttachThreadInput(source, target, false);
            }
        }
    }
}
