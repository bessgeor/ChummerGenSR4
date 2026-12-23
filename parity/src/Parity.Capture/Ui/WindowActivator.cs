using System.Diagnostics;
using System.Text;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Brings a window to the foreground. Windows refuses <c>SetForegroundWindow</c> while another
/// process holds the foreground lock (for example one the user just typed into), so activation is
/// retried a bounded number of times. From the third attempt on, an Alt key tap precedes each try:
/// the process that sent the last input event may take the foreground.
/// </summary>
internal sealed class WindowActivator
{
    public const int Attempts = 10;
    public const int PlainAttempts = 2;
    public static readonly TimeSpan RetryDelay = TimeSpan.FromMilliseconds(200);

    public void Activate(IntPtr handle) => Activate(() => handle);

    /// <summary>Activates the window that <paramref name="current"/> gives at each attempt, since the app can replace its window.</summary>
    public void Activate(Func<IntPtr> current) => Activate(current, TryActivate, RetryDelay);

    internal static void Activate(Func<IntPtr> current, Func<IntPtr, bool> tryActivate, TimeSpan delay)
    {
        IntPtr handle = IntPtr.Zero;
        for (int attempt = 1; attempt <= Attempts; attempt++)
        {
            handle = current();
            if (handle == IntPtr.Zero)
            {
                throw new WindowActivationException("there is no window handle to activate.", causedByApp: true);
            }

            if (attempt > PlainAttempts)
            {
                NativeMethods.keybd_event(NativeMethods.VkMenu, 0, 0, UIntPtr.Zero);
                NativeMethods.keybd_event(NativeMethods.VkMenu, 0, NativeMethods.KeyEventKeyUp, UIntPtr.Zero);
            }

            if (tryActivate(handle))
            {
                return;
            }

            if (attempt < Attempts)
            {
                Thread.Sleep(delay);
            }
        }

        throw Lost(handle, $"window {handle} was not in the foreground after {Attempts} attempts {delay.TotalMilliseconds:0} ms apart");
    }

    /// <summary>The failure of <paramref name="handle"/> to be the foreground window, naming the one that is now.</summary>
    public static WindowActivationException Lost(IntPtr handle, string message)
    {
        IntPtr foreground = NativeMethods.GetForegroundWindow();
        // Zero for a window that no longer exists.
        NativeMethods.GetWindowThreadProcessId(handle, out int app);
        NativeMethods.GetWindowThreadProcessId(foreground, out int holder);
        bool hung = NativeMethods.IsHungAppWindow(handle);
        string state = app == 0 ? "; the app's window is gone" : hung ? "; the app does not respond" : "";
        return new WindowActivationException(
            $"{message} (foreground: {DescribeWindow(foreground)}{state}).", IsCausedByApp(app, hung, holder, ProcessName(holder)));
    }

    /// <summary>The failure of the app with the ID <paramref name="app"/> to take input under a dialog of another process.</summary>
    public static WindowActivationException Blocked(int app, IntPtr dialog, int holder) =>
        new($"another process disabled the app's window with its dialog, {DescribeWindow(dialog)}.", IsCausedByApp(app, hung: false, holder, ProcessName(holder)));

    /// <summary>
    /// Whether the app itself lost the foreground: its window is gone or does not respond, or one of its own windows or
    /// the Windows crash dialog holds it. IDs are zero for no window.
    /// </summary>
    internal static bool IsCausedByApp(int appProcessId, bool hung, int holderProcessId, string holderName) =>
        appProcessId == 0 || hung || holderProcessId == appProcessId || holderName.Equals("WerFault", StringComparison.OrdinalIgnoreCase);

    private static string ProcessName(int processId)
    {
        try
        {
            using Process owner = Process.GetProcessById(processId);
            return owner.ProcessName;
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException)
        {
            return "exited";
        }
    }

    /// <summary>Names a window by handle, title, class and owning process, so a failure shows who holds the foreground.</summary>
    private static string DescribeWindow(IntPtr handle)
    {
        if (handle == IntPtr.Zero)
        {
            return "none";
        }

        StringBuilder title = new(256);
        NativeMethods.GetWindowText(handle, title, title.Capacity);
        StringBuilder className = new(256);
        NativeMethods.GetClassName(handle, className, className.Capacity);
        NativeMethods.GetWindowThreadProcessId(handle, out int processId);
        return $"window {handle} '{title}' of class '{className}' in process {processId} ({ProcessName(processId)})";
    }

    private static bool TryActivate(IntPtr handle)
    {
        uint targetThreadId = NativeMethods.GetWindowThreadProcessId(handle, out _);
        uint sourceThreadId = NativeMethods.GetCurrentThreadId();
        IntPtr foreground = NativeMethods.GetForegroundWindow();
        uint foregroundThreadId = foreground == IntPtr.Zero
            ? sourceThreadId
            : NativeMethods.GetWindowThreadProcessId(foreground, out _);
        bool attachedToForeground = sourceThreadId != foregroundThreadId
                                    && NativeMethods.AttachThreadInput(sourceThreadId, foregroundThreadId, true);
        bool attachedToTarget = sourceThreadId != targetThreadId
                                && targetThreadId != foregroundThreadId
                                && NativeMethods.AttachThreadInput(sourceThreadId, targetThreadId, true);
        try
        {
            NativeMethods.BringWindowToTop(handle);
            return NativeMethods.SetForegroundWindow(handle) && NativeMethods.GetForegroundWindow() == handle;
        }
        finally
        {
            if (attachedToTarget)
            {
                NativeMethods.AttachThreadInput(sourceThreadId, targetThreadId, false);
            }

            if (attachedToForeground)
            {
                NativeMethods.AttachThreadInput(sourceThreadId, foregroundThreadId, false);
            }
        }
    }
}
