namespace Parity.Capture.Ui;

/// <summary>
/// The window that takes input: the main window while it is enabled, otherwise the topmost visible window it owns,
/// which is the modal dialog it shows, followed while that one is disabled by a dialog of its own. Windows also lets another
/// program put its dialog on the app's window, as its sign-in prompt does; that one is never the app's and never acted on.
/// </summary>
internal sealed class ActiveWindowResolver(IWindowGraph graph)
{
    /// <summary>The active window, or <see cref="IntPtr.Zero"/> while a disabled window owns no visible window, as before its dialog shows.</summary>
    /// <exception cref="WindowActivationException">Another program's dialog disabled the app's window.</exception>
    public IntPtr Resolve(IntPtr mainWindow)
    {
        IntPtr window = mainWindow;
        HashSet<IntPtr> visited = [window];
        while (!graph.IsEnabled(window))
        {
            IntPtr owned = graph.OwnedWindows(window).FirstOrDefault();
            if (owned == IntPtr.Zero || !visited.Add(owned))
            {
                return IntPtr.Zero;
            }

            int app = graph.ProcessOf(mainWindow);
            int other = graph.ProcessOf(owned);
            if (app != 0 && other != 0 && app != other)
            {
                throw WindowActivator.Blocked(app, owned, other);
            }

            window = owned;
        }

        return window;
    }
}
