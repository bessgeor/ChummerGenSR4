using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;

namespace Parity.Hosted.Tests;

/// <summary>
/// A form shown on a UI thread of its own in this process and driven as the capture runner drives the app: through its
/// UI Automation access, with the active window resolved from the form and each acting call made by a dialog-safe caller.
/// </summary>
internal sealed class FormHost : IDisposable
{
    private static readonly TimeSpan ActiveWindowTimeout = TimeSpan.FromSeconds(10);

    private static readonly IntPtr DpiUnaware = new(-1);

    private readonly Thread _thread;
    private readonly ActiveWindowResolver _resolver = new(new Win32WindowGraph());
    private readonly MessageRoundTrip _roundTrip = new();
    private readonly DialogSafeCaller _caller = new();
    private readonly Form _form;

    /// <param name="build">Adds the controls to the form.</param>
    /// <param name="scaled">Whether Windows scales the form on a screen above 100 %, as it does the app's windows.</param>
    public FormHost(Action<Form> build, bool scaled = false)
    {
        using ManualResetEventSlim shown = new();
        Form? form = null;
        Exception? failure = null;
        _thread = new Thread(() =>
        {
            try
            {
                if (scaled)
                {
                    NativeMethods.SetThreadDpiAwarenessContext(DpiUnaware);
                }

                form = new Form
                {
                    Name = "frmHosted",
                    Text = "Hosted form",
                    StartPosition = FormStartPosition.Manual,
                    Location = new Point(80, 80),
                    ClientSize = new Size(640, 420),
                    ShowInTaskbar = false,
                };
                build(form);
                form.Shown += (_, _) => shown.Set();
                Application.Run(form);
            }
            catch (Exception error)
            {
                failure = error;
                shown.Set();
            }
        });
        _thread.SetApartmentState(ApartmentState.STA);
        _thread.IsBackground = true;
        _thread.Start();
        if (!shown.Wait(TimeSpan.FromSeconds(30)) || failure is not null || form is null)
        {
            throw new InvalidOperationException("The hosted form was not shown.", failure);
        }

        _form = form;
        Handle = Read(f => f.Handle);
        Actions = new ControlActions(new UiaControlAccess(new ControlFinder(), new KeyboardInput()));
        Context = new ActionContext(ActiveWindow, CurrentWindow, _caller, Settle, Environment.ProcessId);
    }

    public IntPtr Handle { get; }

    public ControlActions Actions { get; }

    public ActionContext Context { get; }

    /// <summary>Reads a value of the form on its UI thread.</summary>
    public T Read<T>(Func<Form, T> read) => (T)_form.Invoke(read, _form)!;

    /// <summary>A control of the form, read on its UI thread.</summary>
    public T Read<TControl, T>(string name, Func<TControl, T> read)
        where TControl : Control =>
        Read(form => read((TControl)form.Controls.Find(name, searchAllChildren: true).Single()));

    /// <summary>Starts work on the form's UI thread, such as showing a modal dialog, without waiting for it.</summary>
    public void Post(Action<Form> work) => _form.BeginInvoke(work, _form);

    /// <summary>Waits until the form shows a modal dialog and returns it.</summary>
    public IntPtr WaitForDialog()
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (true)
        {
            IntPtr window = CurrentWindow();
            if (window != IntPtr.Zero && window != Handle)
            {
                return window;
            }

            if (timer.Elapsed >= ActiveWindowTimeout)
            {
                throw new TimeoutException("The hosted form showed no dialog.");
            }

            Thread.Sleep(50);
        }
    }

    /// <summary>Brings the form to the foreground, which keyboard input such as the context menu key needs.</summary>
    public void Activate() => new WindowActivator().Activate(Handle);

    public IntPtr CurrentWindow() => _resolver.Resolve(Handle);

    /// <summary>Waits until <paramref name="window"/> is the active window of the form.</summary>
    public void WaitUntilActive(IntPtr window)
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (CurrentWindow() != window)
        {
            if (timer.Elapsed >= ActiveWindowTimeout)
            {
                throw new TimeoutException($"The window {window} did not become active.");
            }

            Thread.Sleep(50);
        }
    }

    /// <summary>The kind the capture runner records for the failure <paramref name="action"/> raises.</summary>
    public static Parity.Capture.Ui.ActionFailureKind KindOf(Action action)
    {
        try
        {
            action();
        }
        catch (Exception error)
        {
            return Parity.Capture.Execution.FailureClassifier.Classify(error);
        }

        throw new Xunit.Sdk.XunitException("The action did not fail.");
    }

    public void Dispose()
    {
        if (_thread.IsAlive)
        {
            _form.BeginInvoke(() =>
            {
                foreach (Form open in Application.OpenForms.Cast<Form>().Where(open => open != _form).ToList())
                {
                    open.Close();
                }

                _form.Close();
            });
            _thread.Join(TimeSpan.FromSeconds(30));
        }
    }

    private IntPtr ActiveWindow()
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (true)
        {
            IntPtr window = CurrentWindow();
            if (window != IntPtr.Zero)
            {
                return window;
            }

            if (timer.Elapsed >= ActiveWindowTimeout)
            {
                throw new TimeoutException("The hosted form is disabled and shows no enabled window.");
            }

            Thread.Sleep(50);
        }
    }

    /// <summary>As the capture runner settles: the form handles a message, a kept call whose window closed has returned, the form paints.</summary>
    private void Settle()
    {
        _roundTrip.Wait(Handle);
        _caller.CheckKeptCalls(CurrentWindow);
        Thread.Sleep(50);
    }
}
