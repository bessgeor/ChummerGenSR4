using System.Runtime.InteropServices;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Waits until the text cursor of the active window has just appeared, so that every capture of a focused text box shows
/// it. Without this a blinking cursor is in one capture and missing in another, a difference of a few pixels.
/// </summary>
internal sealed class CaretPhase(TimeProvider time)
{
    private const uint NeverBlinks = uint.MaxValue;
    private const uint CaretVisible = 1;
    private static readonly TimeSpan Poll = TimeSpan.FromMilliseconds(5);

    /// <summary>Waits as <see cref="WaitUntilVisible(IntPtr)"/> does; false when the window is not the foreground window afterwards.</summary>
    public bool WaitUntilVisibleInForeground(IntPtr window)
    {
        WaitUntilVisible(window);
        return NativeMethods.GetForegroundWindow() == window;
    }

    /// <summary>Returns at once for a window whose thread has no text cursor, or when text cursors do not blink.</summary>
    public void WaitUntilVisible(IntPtr window)
    {
        uint blink = NativeMethods.GetCaretBlinkTime();
        if (blink is not (0 or NeverBlinks))
        {
            WaitUntilVisible(() => IsVisible(window), TimeSpan.FromMilliseconds(blink), Thread.Sleep);
        }
    }

    /// <summary>
    /// Waits for the cursor to turn visible, or to stay visible for longer than it does when it blinks, which it stops
    /// doing after a while without input. <paramref name="isVisible"/> is null when there is no cursor. A cursor that
    /// stays hidden for two whole periods is hidden by the app, and the capture goes on without it.
    /// </summary>
    internal void WaitUntilVisible(Func<bool?> isVisible, TimeSpan blink, Action<TimeSpan> sleep)
    {
        long start = time.GetTimestamp();
        bool wasHidden = false;
        while (isVisible() is { } visible)
        {
            TimeSpan elapsed = time.GetElapsedTime(start);
            if (visible && (wasHidden || elapsed > blink + blink / 4) || elapsed > blink * 4)
            {
                return;
            }

            wasHidden |= !visible;
            sleep(Poll);
        }
    }

    /// <summary>Whether the text cursor of the window's thread is visible now; null without one.</summary>
    internal static bool? IsVisible(IntPtr window)
    {
        NativeMethods.GuiThreadInfo info = new() { Size = Marshal.SizeOf<NativeMethods.GuiThreadInfo>() };
        uint thread = NativeMethods.GetWindowThreadProcessId(window, out _);
        return NativeMethods.GetGUIThreadInfo(thread, ref info) && info.Caret != IntPtr.Zero ? (info.Flags & CaretVisible) != 0 : null;
    }
}
