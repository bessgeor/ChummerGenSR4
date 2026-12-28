using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.UiTree;

namespace Parity.Tests.Fakes;

/// <summary>A UI driver whose app has a fixed set of tabs and labels and scripted failures.</summary>
internal sealed class ScriptedUiDriver : IUiDriver
{
    public HashSet<string> Tabs { get; } = new(StringComparer.Ordinal);

    public HashSet<string> MissingLabels { get; } = new(StringComparer.Ordinal);

    /// <summary>Controls every acting call on fails to find.</summary>
    public HashSet<string> MissingControls { get; } = new(StringComparer.Ordinal);

    /// <summary>Whether a click changes the open character, as a button that saves it would: it appends the executable path to the file.</summary>
    public bool ClickWritesTheCharacter { get; set; }

    /// <summary>Whether every message box answer finds no message box.</summary>
    public bool NoMessageBox { get; set; }

    public Exception? LaunchFailure { get; set; }

    public int ActivationFailuresBeforeCapture { get; set; } = -1;

    /// <summary>Thrown by the first activations, one each.</summary>
    public Queue<Exception> ActivationFailures { get; } = [];

    public bool PointerMovedBeforeCapture { get; set; }

    /// <summary>The numbers of the captures, counted over all sessions from 1, before which the pointer moves.</summary>
    public HashSet<int> PointerMovesAtCaptures { get; } = [];

    public Color CaptureColor { get; set; } = Color.White;

    /// <summary>Thrown by every tree request when set.</summary>
    public Exception? TreeFailure { get; set; }

    /// <summary>A control on which an acting call returns only once the app is ended, as one does while a dialog is open.</summary>
    public string? HangingControl { get; set; }

    public List<string> Calls { get; } = [];

    public bool Disposed { get; private set; }

    public IAppSession Launch(string executablePath, string characterPath, UiTiming timing)
    {
        Calls.Add($"launch:{Path.GetFileName(executablePath)}");
        if (LaunchFailure is not null)
        {
            throw LaunchFailure;
        }

        return new Session(this, executablePath, characterPath);
    }

    private sealed class Session(ScriptedUiDriver owner, string executablePath, string characterPath) : IAppSession
    {
        private readonly ManualResetEventSlim _aborted = new();
        private bool _nextIsCapture;

        public void Activate()
        {
            if (owner.ActivationFailures.TryDequeue(out Exception? failure))
            {
                throw failure;
            }

            if (_nextIsCapture && owner.ActivationFailuresBeforeCapture == 0)
            {
                throw new WindowActivationException("scripted foreground loss", causedByApp: true);
            }
        }

        public void SelectTab(string tabName)
        {
            owner.Calls.Add($"selectTab:{tabName}");
            if (!owner.Tabs.Contains(tabName))
            {
                throw new TabNotFoundException($"No tab named '{tabName}'.");
            }
        }

        public void WaitForLabel(string label)
        {
            owner.Calls.Add($"waitFor:{label}");
            if (owner.MissingLabels.Contains(label))
            {
                throw new TimeoutException($"Timed out waiting for visible UI label '{label}'.");
            }

            _nextIsCapture = true;
        }

        public void Wait(int milliseconds) => owner.Calls.Add($"wait:{milliseconds}");

        public void SetValue(string control, string value) => Act($"setValue:{control}={value}", control);

        public void Click(string control)
        {
            Act($"click:{control}", control);
            if (owner.ClickWritesTheCharacter)
            {
                File.AppendAllText(characterPath, $"<!-- {executablePath} -->");
            }
        }

        public void SelectItem(string control, string item) => Act($"selectItem:{control}={item}", control);

        public void ContextMenu(string control, string item) => Act($"contextMenu:{control}={item}", control);

        public void ContextMenu(string control) => Act($"contextMenu:{control}", control);

        public void AnswerMessageBox(MessageBoxButtonRole button)
        {
            owner.Calls.Add($"answerMessageBox:{button}");
            if (owner.NoMessageBox)
            {
                throw new ActionFailedException(ActionFailureKind.NoMessageBox, "The active window 'Fake' is not a message box.");
            }
        }

        public void SaveReload() => owner.Calls.Add("saveReload");

        public void Hover(string control) => Act($"hover:{control}", control);

        private void Act(string call, string control)
        {
            owner.Calls.Add(call);
            if (control == owner.HangingControl)
            {
                Assert.True(_aborted.Wait(TimeSpan.FromSeconds(30)));
            }

            if (owner.MissingControls.Contains(control))
            {
                throw new ActionFailedException(ActionFailureKind.NotFound, $"No enabled control '{control}' is on screen.");
            }
        }

        public Bitmap Capture()
        {
            owner.Calls.Add("capture");
            if (owner.PointerMovedBeforeCapture || owner.PointerMovesAtCaptures.Contains(owner.Calls.Count(call => call == "capture")))
            {
                throw new PointerException("scripted pointer move");
            }

            Bitmap bitmap = new(4, 2);
            using Graphics graphics = Graphics.FromImage(bitmap);
            graphics.Clear(owner.CaptureColor);
            return bitmap;
        }

        /// <summary>A main window holding one button, named after the number of trees read so far.</summary>
        public IReadOnlyList<UiNode> DescribeTree()
        {
            owner.Calls.Add("tree");
            if (owner.TreeFailure is not null)
            {
                throw owner.TreeFailure;
            }

            int count = owner.Calls.Count(call => call == "tree");
            return
            [
                Node(null, "frmMain", "ControlType.Window"),
                Node(0, $"cmdButton{count}", "ControlType.Button"),
            ];
        }

        public void LeaveControl() => owner.Calls.Add("leaveControl");

        public void Abort()
        {
            owner.Calls.Add("abort");
            _aborted.Set();
        }

        public void Dispose() => owner.Disposed = true;

        private static UiNode Node(int? parent, string automationId, string controlType) => new()
        {
            Parent = parent,
            AutomationId = automationId,
            Name = automationId,
            ControlType = controlType,
            ClassName = "WindowsForms10.Window",
            Enabled = true,
            Bounds = new UiBounds { X = 0, Y = 0, Width = 10, Height = 10 },
        };
    }
}
