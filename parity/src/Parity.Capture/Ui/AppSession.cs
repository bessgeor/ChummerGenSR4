using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Parity.Capture.Interop;
using Parity.Cases;

namespace Parity.Capture.Ui;

/// <summary>
/// One running app process. Keeps the main window handle and resolved tab items, and re-resolves
/// them when the app recreates its window or tab controls. Every action applies to the active window: the
/// main window, or the modal dialog it shows. A save and reload replaces the process with a new one on the same file.
/// </summary>
internal sealed class AppSession(
    Process process,
    Func<Process> restart,
    string characterPath,
    UiTiming timing,
    WindowFinder finder,
    WindowActivator activator,
    WindowGeometry geometry,
    TabNavigator tabs,
    LabelWaiter labels,
    WindowCapturer capturer,
    PointerParker pointer,
    TextCursor cursor,
    KeyboardCues cues,
    CurrentTimePickers pickers,
    CurrentTimeLists lists,
    StillPicture still,
    UiTreeReader trees,
    ActiveWindowResolver activeWindows,
    ControlActions controls,
    SaveReloader reloader,
    MessageRoundTrip roundTrip,
    HoverActions hovers,
    DialogSafeCaller caller) : IAppSession
{
    private static readonly TimeSpan WindowTimeout = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan LiveWindowTimeout = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan InputIdleTimeout = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan FirstSelectionCheck = TimeSpan.FromMilliseconds(250);
    private static readonly TimeSpan SelectionTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan CharacterFormTimeout = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan ActiveWindowTimeout = TimeSpan.FromSeconds(10);

    private const int ForegroundAttempts = 3;

    private readonly Dictionary<string, AccessibleTab> _tabCache = new(StringComparer.Ordinal);
    private IntPtr _tabWindow;
    private IntPtr _mainWindow;
    private IntPtr _statusBar;
    private IntPtr _stableWindow;
    private Rectangle? _stableBounds;
    private Point _pointerSpot;
    private Process _process = process;
    private readonly Lock _processGate = new();
    private bool _aborted;
    private readonly SessionHover _hover = new(hovers);
    private readonly SessionMenu _menu = new();

    /// <summary>When the app first started: a time it noted before a save and reload is as much of this run as a later one.</summary>
    private readonly DateTime _firstStart = process.StartTime;

    /// <summary>
    /// Waits for a window and input idle, then maximizes and activates the largest window, waits
    /// for input idle and stable bounds, and parks the pointer on its title bar before the startup
    /// delay. Activating before the app is idle races its own startup.
    /// </summary>
    public void WaitUntilReady()
    {
        finder.WaitForMainWindow(_process, WindowTimeout);
        WaitForInputIdle();
        _mainWindow = finder.WaitForMainWindow(_process, WindowTimeout);
        MaximizeAndActivate();
        WaitForInputIdle();
        _pointerSpot = pointer.Park(WaitForStableBounds());
        Thread.Sleep(timing.StartupDelay);
        _process.Refresh();
        WaitForInputIdle();
        WaitForStableBounds();
        EnsureCharacterOpen();
    }

    /// <summary>Raises the failure of an earlier action's call that ended after its action, then activates the active window.</summary>
    public void Activate()
    {
        caller.CheckKeptCalls(TryActiveWindow);
        _hover.LeaveCaptured();
        _menu.LeaveCaptured();
        activator.Activate(ActiveWindow);
    }

    public void SelectTab(string tabName)
    {
        LeaveShown();
        IntPtr window = ActiveWindow();
        if (window != _tabWindow)
        {
            _tabCache.Clear();
            _tabWindow = window;
        }

        if (!_tabCache.TryGetValue(tabName, out AccessibleTab? tab))
        {
            tab = tabs.Find(window, tabName);
            _tabCache[tabName] = tab;
        }

        try
        {
            tabs.Select(tab);
        }
        catch (COMException)
        {
            // WinForms can recreate a tab control while a form loads; resolve it again once.
            tab = Rediscover(window, tabName, "a selection error");
            tabs.Select(tab);
        }

        if (IsSelectedWithin(tab, FirstSelectionCheck))
        {
            return;
        }

        // The control can replace its MSAA object while handling the default action.
        tab = Rediscover(window, tabName, "a missed selection");
        tabs.Select(tab);
        if (!IsSelectedWithin(tab, SelectionTimeout))
        {
            throw new TimeoutException(
                $"Tab '{tabName}' was not selected within {SelectionTimeout.TotalSeconds:0} s. {tabs.DescribeSelection(tab)}");
        }
    }

    public void WaitForLabel(string label)
    {
        WaitForStableBounds();
        labels.WaitForVisibleLabel(ActiveWindow, label);
        Thread.Sleep(timing.Settle);
    }

    public void Wait(int milliseconds) => Thread.Sleep(milliseconds);

    public void SetValue(string control, string value) => controls.SetValue(LeftActing(), control, value);

    public void Click(string control) => controls.Click(LeftActing(), control);

    public void SelectItem(string control, string item) => controls.SelectItem(LeftActing(), control, item);

    public void ContextMenu(string control, string item) => controls.ContextMenu(LeftActing(), control, item);

    public void ContextMenu(string control)
    {
        ActionContext context = LeftActing();
        IntPtr window = ActiveWindow();
        _menu.Hold(control, controls.ShowMenu(context, control), window);
    }

    public void AnswerMessageBox(MessageBoxButtonRole button) => controls.AnswerMessageBox(LeftActing(), button);

    /// <summary>
    /// Does what a capture does to the window before the pointer rests, so that the tooltip is raised over the window as the
    /// next capture shows it, and no focus that moves closes it before it is pictured.
    /// </summary>
    public void Hover(string control)
    {
        LeaveShown();
        WaitForStableBounds();
        IntPtr window = ActiveWindow();
        activator.Activate(window);
        if (LeaveControl(window))
        {
            cues.Hide(window);
        }

        _hover.Start(Acting(), control, _pointerSpot);
    }

    /// <summary>
    /// Saves from the character form, closes the app, which must exit by itself, and opens the saved file in a new
    /// process, waiting for it as at startup.
    /// </summary>
    public void SaveReload()
    {
        LeaveShown();
        IntPtr main = LiveWindow();
        reloader.SaveAndClose(
            new SaveTarget(main, ActiveWindow(), characterPath, () => roundTrip.Wait(main), () => ControlFinder.Title(ActiveWindow())),
            new ProcessApp(_process));
        Process next = restart();
        lock (_processGate)
        {
            _process.Dispose();
            _process = next;
            if (_aborted)
            {
                End(next);
            }
        }

        _tabCache.Clear();
        _tabWindow = IntPtr.Zero;
        _stableWindow = IntPtr.Zero;
        _stableBounds = null;
        WaitUntilReady();
    }

    /// <summary>
    /// Captures the active window; only the character form has a status bar to move the focus to. The app can ask
    /// something when a control loses the focus: that window is then the active one, and it is captured.
    /// </summary>
    public Bitmap Capture()
    {
        _menu.LeaveCaptured();
        // A hover and a pending menu end each other, so at most one of them is drawn.
        return _menu.Pending ? _menu.Capture(CaptureWindow) : _hover.Capture(CaptureWindow);
    }

    private WindowPicture CaptureWindow()
    {
        Rectangle bounds = WaitForStableBounds();
        IntPtr window = ActiveWindow();
        activator.Activate(window);
        // The waits are long enough for another window to take the foreground, and with it the focus.
        for (int attempt = 1; ; attempt++)
        {
            if (!LeaveControl(window))
            {
                return CaptureWindow();
            }

            // After each activation, which presses a key and so can show them again.
            cues.Hide(window);
            if (pickers.Fix(window, _firstStart, () => lists.Fix(window, _firstStart, () => CaptureAtRest(window, bounds))) is { } picture)
            {
                return new WindowPicture(picture, bounds, window);
            }

            if (attempt == ForegroundAttempts)
            {
                throw WindowActivator.Lost(window, $"another window took the foreground in each of {ForegroundAttempts} attempts to capture it");
            }

            activator.Activate(window);
        }
    }

    public void LeaveControl()
    {
        LeaveShown();
        IntPtr window = ActiveWindow();
        activator.Activate(window);
        LeaveControl(window);
    }

    /// <summary>Moves the focus of the character form to its status bar; false when the app opened a window because of that.</summary>
    private bool LeaveControl(IntPtr window)
    {
        if (window != LiveWindow())
        {
            return true;
        }

        IntPtr statusBar = StatusBar(window);
        return caller.Run("focus the status bar", () => capturer.Focus(statusBar), TryActiveWindow, DialogSafeCaller.Timeout);
    }

    /// <summary>
    /// The status bar of the character form. Finding it reads the form's whole tree, which takes seconds on a full tab, so
    /// it is found again only when it is gone.
    /// </summary>
    private IntPtr StatusBar(IntPtr window)
    {
        if (!NativeMethods.IsChild(window, _statusBar) || !NativeMethods.IsWindowVisible(_statusBar))
        {
            _statusBar = capturer.FindStatusBar(window);
        }

        return _statusBar != IntPtr.Zero
            ? _statusBar
            : throw new InvalidOperationException("Could not find the status bar window to normalize focus.");
    }

    /// <summary>
    /// Waits until the window has painted, and captures it with the pointer where it was parked, or where a hover rests
    /// it; null when it was not the foreground window before and after that.
    /// </summary>
    private Bitmap? CaptureAtRest(IntPtr window, Rectangle bounds)
    {
        Point rest = _hover.Resting ?? _pointerSpot;
        still.Wait(() => capturer.Capture(window, bounds, cursor), Thread.Sleep);
        if (NativeMethods.GetForegroundWindow() != window)
        {
            return null;
        }

        pointer.EnsureAt(rest);
        Bitmap picture = capturer.Capture(window, bounds, cursor);
        try
        {
            pointer.EnsureAt(rest);
            if (NativeMethods.GetForegroundWindow() == window)
            {
                return picture;
            }
        }
        catch
        {
            picture.Dispose();
            throw;
        }

        picture.Dispose();
        return null;
    }

    public IReadOnlyList<Parity.Contracts.UiTree.UiNode> DescribeTree() => _menu.Describe(_hover.Describe(trees.Read(ActiveWindow())));

    public void Abort()
    {
        lock (_processGate)
        {
            _aborted = true;
            End(_process);
        }

        ReturnPointer();
    }

    /// <summary>Takes the pointer off a hovered control while the session ends, whatever ended it.</summary>
    private void ReturnPointer()
    {
        try
        {
            _hover.Leave();
        }
        catch (PointerException)
        {
            // The session ends; the next one parks the pointer itself, and fails if it cannot.
        }
    }

    private static void End(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception or AggregateException && process.WaitForExit(5000))
        {
            // It ended by itself in the meantime, which ends every call into it as well.
        }
    }

    public void Dispose()
    {
        ReturnPointer();
        _menu.Drop();
        try
        {
            if (!_process.HasExited)
            {
                _process.CloseMainWindow();
                if (!_process.WaitForExit(500))
                {
                    _process.Kill(entireProcessTree: true);
                    _process.WaitForExit();
                }
            }
        }
        finally
        {
            _process.Dispose();
        }
    }

    /// <summary>Maximizes and activates the main window, and the new one if the app replaces it while it loads.</summary>
    private void MaximizeAndActivate()
    {
        IntPtr maximized = IntPtr.Zero;
        activator.Activate(() =>
        {
            IntPtr window = LiveWindow();
            if (window != maximized)
            {
                NativeMethods.ShowWindow(window, NativeMethods.SwMaximize);
                maximized = window;
            }

            return window;
        });
    }

    private IntPtr LiveWindow()
    {
        if (finder.IsLiveWindow(_mainWindow, _process.Id))
        {
            return _mainWindow;
        }

        Stopwatch timer = Stopwatch.StartNew();
        while (timer.Elapsed < LiveWindowTimeout)
        {
            _process.Refresh();
            if (_process.HasExited)
            {
                throw new ActionFailedException(ActionFailureKind.WindowGone, $"The app exited with code {_process.ExitCode} during the case.");
            }

            IntPtr handle = finder.FindMainWindow(_process.Id);
            if (handle != IntPtr.Zero)
            {
                _mainWindow = handle;
                _tabCache.Clear();
                return handle;
            }

            Thread.Sleep(200);
        }

        throw new ActionFailedException(
            ActionFailureKind.WindowGone, $"The app's main window disappeared for more than {LiveWindowTimeout.TotalSeconds:0} s.");
    }

    private ActionContext Acting() => new(ActiveWindow, TryActiveWindow, caller, Settle, _process.Id);

    /// <summary>For an action that changes the app, which a hover or shown menu before it does not outlive.</summary>
    private ActionContext LeftActing()
    {
        LeaveShown();
        return Acting();
    }

    /// <summary>Ends a hover and forgets a shown menu.</summary>
    private void LeaveShown()
    {
        _menu.Drop();
        _hover.Leave();
    }

    /// <summary>
    /// After an acting call: the app handles a message, so its handlers have run; a call whose dialog has closed has
    /// returned; then the settle time passes for the app to paint.
    /// </summary>
    private void Settle()
    {
        roundTrip.Wait(LiveWindow());
        caller.CheckKeptCalls(TryActiveWindow);
        Thread.Sleep(timing.Settle);
    }

    /// <summary>The active window as it is now, or <see cref="IntPtr.Zero"/> while a disabled window shows none yet.</summary>
    private IntPtr TryActiveWindow() => activeWindows.Resolve(LiveWindow());

    /// <summary>The active window; a disabled window that owns no enabled one for <see cref="ActiveWindowTimeout"/> is a failure.</summary>
    private IntPtr ActiveWindow()
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (true)
        {
            IntPtr window = TryActiveWindow();
            if (window != IntPtr.Zero)
            {
                return window;
            }

            if (timer.Elapsed >= ActiveWindowTimeout)
            {
                throw new ActionFailedException(
                    ActionFailureKind.Timeout,
                    $"The app's window is disabled and has no enabled dialog for {ActiveWindowTimeout.TotalSeconds:0} s.");
            }

            Thread.Sleep(100);
        }
    }

    /// <summary>Returns the cached bounds when the active window is the same and still has them; otherwise waits for stability.</summary>
    private Rectangle WaitForStableBounds()
    {
        IntPtr window = ActiveWindow();
        if (_stableWindow == window && _stableBounds is { } cached && geometry.GetVisibleBounds(window) == cached)
        {
            return cached;
        }

        Rectangle bounds = geometry.WaitForStableBounds(ActiveWindow, timing.Settle);
        _stableWindow = ActiveWindow();
        _stableBounds = bounds;
        return bounds;
    }

    /// <summary>
    /// The character form has a status bar. Without one, the largest window is something else, such
    /// as an unhandled-exception dialog, and the character did not open.
    /// </summary>
    private void EnsureCharacterOpen()
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (timer.Elapsed < CharacterFormTimeout)
        {
            if (capturer.FindStatusBar(LiveWindow()) != IntPtr.Zero)
            {
                return;
            }

            Thread.Sleep(200);
        }

        string title = System.Windows.Automation.AutomationElement.FromHandle(LiveWindow()).Current.Name;
        throw new InvalidOperationException(
            $"The character did not open within {CharacterFormTimeout.TotalSeconds:0} s: the largest window is '{title}' and has no status bar.");
    }

    private void WaitForInputIdle()
    {
        if (!_process.WaitForInputIdle(InputIdleTimeout))
        {
            throw new TimeoutException($"The app did not become idle within {InputIdleTimeout.TotalSeconds:0} s.");
        }
    }

    /// <summary>A stale MSAA object while polling counts as not selected; the caller re-resolves the tab.</summary>
    private bool IsSelectedWithin(AccessibleTab tab, TimeSpan timeout)
    {
        try
        {
            return tabs.WaitUntilSelected(tab, timeout);
        }
        catch (COMException)
        {
            return false;
        }
    }

    /// <summary>Resolves the tab again; a tab that vanished here is a failure, never an optional absence.</summary>
    private AccessibleTab Rediscover(IntPtr window, string tabName, string reason)
    {
        _tabCache.Remove(tabName);
        try
        {
            AccessibleTab tab = tabs.Find(window, tabName);
            _tabCache[tabName] = tab;
            return tab;
        }
        catch (TabNotFoundException error)
        {
            throw new InvalidOperationException($"Tab '{tabName}' disappeared while retrying after {reason}.", error);
        }
    }
}
