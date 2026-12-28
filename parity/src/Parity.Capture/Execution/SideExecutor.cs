using System.Diagnostics;
using System.Drawing.Imaging;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.UiTree;

namespace Parity.Capture.Execution;

/// <summary>
/// Runs every action of a case on one side and records exactly one outcome per action. A failure
/// stops the side; the actions after it are recorded as not run. With a tree recorder, each capture's UI tree is
/// read right after its bitmap, and a tree that cannot be read or written fails the capture action.
/// </summary>
internal sealed class SideExecutor(IUiDriver driver)
{
    private const string NotSelected = "not selected by --capture";

    public ActionLimit Limit { get; init; } = new(ActionLimit.Default);

    public SideRun Run(
        string side,
        string executablePath,
        ParityCase parityCase,
        string characterPath,
        UiTiming timing,
        IReadOnlySet<string>? captureFilter,
        Func<string, string> capturePath,
        UiTreeRecorder? trees = null)
    {
        Stopwatch timer = Stopwatch.StartNew();
        IReadOnlyList<ParityAction> actions = parityCase.Actions;
        List<ActionRecord> records = [];
        Dictionary<string, string> captures = new(StringComparer.Ordinal);
        string? failure = null;
        bool interrupted = false;
        IAppSession session;
        try
        {
            session = driver.Launch(executablePath, characterPath, timing);
        }
        catch (Exception error)
        {
            failure = $"startup: {Describe(error)}";
            records.AddRange(actions.Select((action, index) => Record(index, action, OutcomeKind.NotRun, null)));
            return new SideRun(side, records, captures, failure, timer.Elapsed) { Interrupted = IsInterruption(error) };
        }

        using (session)
        {
            string? absentTab = null;
            for (int index = 0; index < actions.Count; index++)
            {
                ParityAction action = actions[index];
                if (failure is not null)
                {
                    records.Add(Record(index, action, OutcomeKind.NotRun, null));
                    continue;
                }

                if (absentTab is not null && action is not SelectTabAction)
                {
                    if (IsFiltered(action, captureFilter))
                    {
                        records.Add(Record(index, action, OutcomeKind.Filtered, NotSelected));
                        continue;
                    }

                    records.Add(Record(index, action, OutcomeKind.SkippedOptional, $"optional tab '{absentTab}' is absent"));
                    continue;
                }

                absentTab = null;
                bool filtered = IsFiltered(action, captureFilter);

                try
                {
                    TimeSpan asked = action is WaitAction wait ? TimeSpan.FromMilliseconds(wait.Milliseconds) : TimeSpan.Zero;
                    Limit.Run(session, asked, () =>
                    {
                        session.Activate();
                        if (filtered)
                        {
                            // The app may ask something then, which a later action answers.
                            session.LeaveControl();
                        }
                        else
                        {
                            Perform(session, action, captures, capturePath, trees);
                        }
                    });
                    records.Add(filtered ? Record(index, action, OutcomeKind.Filtered, NotSelected) : Record(index, action, OutcomeKind.Performed, null));
                }
                catch (TabNotFoundException error) when (action is SelectTabAction { Optional: true } optionalTab)
                {
                    absentTab = optionalTab.TabName;
                    records.Add(Record(index, action, OutcomeKind.OptionalAbsent, error.Message));
                }
                catch (Exception error)
                {
                    string reason = Describe(error);
                    interrupted = IsInterruption(error);
                    failure = $"action {index} ({action.Describe()}): {reason}";
                    records.Add(Record(index, action, OutcomeKind.Failed, reason, FailureClassifier.Classify(error)));
                }
            }
        }

        return new SideRun(side, records, captures, failure, timer.Elapsed) { Interrupted = interrupted };
    }

    private static void Perform(
        IAppSession session,
        ParityAction action,
        Dictionary<string, string> captures,
        Func<string, string> capturePath,
        UiTreeRecorder? trees)
    {
        switch (action)
        {
            case SelectTabAction selectTab:
                session.SelectTab(selectTab.TabName);
                break;
            case WaitForAction waitFor:
                session.WaitForLabel(waitFor.Label);
                break;
            case WaitAction wait:
                session.Wait(wait.Milliseconds);
                break;
            case SetValueAction setValue:
                session.SetValue(setValue.Control, setValue.Value);
                break;
            case ClickAction click:
                session.Click(click.Control);
                break;
            case SelectItemAction selectItem:
                session.SelectItem(selectItem.Control, selectItem.Item);
                break;
            case ContextMenuAction contextMenu:
                session.ContextMenu(contextMenu.Control, contextMenu.Item);
                break;
            case ShowContextMenuAction showMenu:
                session.ContextMenu(showMenu.Control);
                break;
            case AnswerMessageBoxAction answer:
                session.AnswerMessageBox(answer.Button);
                break;
            case SaveReloadAction:
                session.SaveReload();
                break;
            case HoverAction hover:
                session.Hover(hover.Control);
                break;
            case CaptureAction capture:
                string path = capturePath(capture.CaptureName);
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                using (Bitmap bitmap = session.Capture())
                {
                    // Read before anything is written, so a tree that cannot be read leaves no file of the failed capture.
                    IReadOnlyList<UiNode>? tree = trees?.Read(capture.CaptureName, session);
                    bitmap.Save(path, ImageFormat.Png);
                    if (tree is not null)
                    {
                        trees!.Write(capture.CaptureName, tree);
                    }
                }

                captures.Add(capture.CaptureName, path);
                break;
            default:
                throw new InvalidOperationException($"Unsupported action {action.Describe()}.");
        }
    }

    private static bool IsFiltered(ParityAction action, IReadOnlySet<string>? captureFilter) =>
        action is CaptureAction capture && captureFilter is not null && !captureFilter.Contains(capture.CaptureName);

    private static ActionRecord Record(int index, ParityAction action, OutcomeKind outcome, string? reason, ActionFailureKind? kind = null) =>
        new(index, action.Describe(), action.Required, outcome, reason, kind);

    private static bool IsInterruption(Exception error) => error is PointerException or WindowActivationException { CausedByApp: false };

    private static string Describe(Exception error) =>
        error is WindowActivationException or PointerException or ActionFailedException ? error.Message : $"{error.GetType().Name}: {error.Message}";
}
