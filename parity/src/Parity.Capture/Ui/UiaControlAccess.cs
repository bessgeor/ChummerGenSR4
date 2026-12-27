using System.Diagnostics;
using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;
using Parity.Cases;

namespace Parity.Capture.Ui;

/// <summary>Finds and operates controls through UI Automation, and shows context menus with the context menu key.</summary>
internal sealed class UiaControlAccess(ControlFinder finder, KeyboardInput keyboard) : IControlAccess
{
    public static readonly TimeSpan MenuTimeout = TimeSpan.FromSeconds(5);

    /// <summary>How long an opened combo box may take to show an item.</summary>
    public static readonly TimeSpan ItemTimeout = TimeSpan.FromSeconds(2);

    public IValueBox FindValueBox(Func<IntPtr> window, string control)
    {
        AutomationElement element = finder.Find(window, control);
        AutomationElement edit = EditElementOf(element);
        if (element.Current.ControlType == ControlType.ComboBox && edit == element)
        {
            throw new ActionFailedException(ActionFailureKind.WrongType, $"'{control}' is a drop-down list without an edit box.");
        }

        if (edit.TryGetCurrentPattern(ValuePattern.Pattern, out object? pattern))
        {
            ValuePattern value = (ValuePattern)pattern;
            if (!value.Current.IsReadOnly)
            {
                return new UiaValueBox(element, edit, () => value.Current.Value, value.SetValue, keyboard, control);
            }
        }
        else if (MultilineText.Of(edit) is { } text)
        {
            return new UiaValueBox(element, edit, text.Read, text.Replace, keyboard, control);
        }

        throw new ActionFailedException(ActionFailureKind.WrongType, $"'{control}' has no editable value.");
    }

    /// <summary>
    /// A radio button is selected, and whether it is selected is read, through its selection item pattern, or else it is
    /// invoked and its checked state read from its button window; a radio button that allows neither takes no click. Any
    /// other control is invoked, or else toggled. An owner-drawn button keeps no checked state in its window, so a click
    /// on such a radio button, read that way, fails as not selected.
    /// </summary>
    public ControlPress? FindPress(Func<IntPtr> window, string control)
    {
        AutomationElement element = finder.Find(window, control);
        if (element.Current.ControlType == ControlType.RadioButton)
        {
            if (element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out object? selection))
            {
                SelectionItemPattern radio = (SelectionItemPattern)selection;
                return new ControlPress(radio.Select, () => radio.Current.IsSelected);
            }

            IntPtr handle = new(element.Current.NativeWindowHandle);
            return handle != IntPtr.Zero && element.TryGetCurrentPattern(InvokePattern.Pattern, out object? press)
                ? new ControlPress(((InvokePattern)press).Invoke, () => NativeMethods.SendMessage(handle, NativeMethods.BmGetCheck, IntPtr.Zero, IntPtr.Zero) == new IntPtr(NativeMethods.BstChecked))
                : null;
        }

        if (element.TryGetCurrentPattern(InvokePattern.Pattern, out object? invoke))
        {
            return new ControlPress(((InvokePattern)invoke).Invoke);
        }

        return element.TryGetCurrentPattern(TogglePattern.Pattern, out object? toggle) ? new ControlPress(((TogglePattern)toggle).Toggle) : null;
    }

    /// <summary>
    /// The item among the control's descendants. A combo box that does not show its items while it is closed is opened
    /// with its expand pattern and searched until the item shows; it is closed again before the item is selected, or when
    /// the search fails.
    /// </summary>
    public ISelectableItem FindItem(Func<IntPtr> window, string control, string item)
    {
        AutomationElement element = finder.Find(window, control);
        if (SelectableItem(element, item) is { } found)
        {
            return new UiaSelectableItem(found);
        }

        if (element.Current.ControlType == ControlType.ComboBox
            && element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out object? expandable))
        {
            ExpandCollapsePattern dropDown = (ExpandCollapsePattern)expandable;
            Action close = () =>
            {
                if (dropDown.Current.ExpandCollapseState != ExpandCollapseState.Collapsed)
                {
                    dropDown.Collapse();
                }
            };
            SelectionItemPattern? shown;
            try
            {
                dropDown.Expand();
                shown = ShownItem(element, dropDown, item);
            }
            catch
            {
                close();
                throw;
            }

            if (shown is not null)
            {
                return new UiaSelectableItem(shown, close);
            }

            close();
        }

        throw new ActionFailedException(ActionFailureKind.NoItem, $"'{control}' has no selectable item '{item}'.");
    }

    /// <summary>
    /// The item of a combo box that was just opened. The list can take a moment to show up among the descendants, so it
    /// is looked for until it is there or <see cref="ItemTimeout"/> has passed. Windows closes the list again when the
    /// window loses the foreground just then; a closed one is opened again.
    /// </summary>
    private static SelectionItemPattern? ShownItem(AutomationElement comboBox, ExpandCollapsePattern dropDown, string item)
    {
        Stopwatch timer = Stopwatch.StartNew();
        while (true)
        {
            if (SelectableItem(comboBox, item) is { } shown)
            {
                return shown;
            }

            if (timer.Elapsed >= ItemTimeout)
            {
                return null;
            }

            Thread.Sleep(50);
            if (dropDown.Current.ExpandCollapseState == ExpandCollapseState.Collapsed)
            {
                dropDown.Expand();
            }
        }
    }

    private static SelectionItemPattern? SelectableItem(AutomationElement element, string item)
    {
        foreach (AutomationElement candidate in element.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.NameProperty, item)))
        {
            if (candidate.TryGetCurrentPattern(SelectionItemPattern.Pattern, out object? pattern))
            {
                return (SelectionItemPattern)pattern;
            }
        }

        return null;
    }

    public IContextMenu OpenContextMenu(ActionContext context, string control)
    {
        AutomationElement element = finder.Find(context.ActiveWindow, control);
        HashSet<IntPtr> before = [.. TopLevelWindows(context.ProcessId)];
        element.SetFocus();
        keyboard.Press(NativeMethods.VkApps);
        return new UiaContextMenu(WaitForMenu(context, control, before), keyboard);
    }

    /// <summary>
    /// Presses a button of a standard message box by sending the dialog the command its button sends, so neither the
    /// pointer nor the keyboard is used. A standard message box is a dialog of the class <c>#32770</c> whose child windows
    /// are only buttons and static texts, one of them the message text with the item ID <c>0xFFFF</c>; Windows gives each
    /// button the item ID of its role, except the single button of an OK box (besides a Help button), which has the ID of
    /// Cancel so that Escape presses it.
    /// </summary>
    public Action FindMessageBoxButton(IntPtr window, MessageBoxButtonRole button)
    {
        if (!IsMessageBox(window, out List<(IntPtr Handle, int Id, string Text)> buttons))
        {
            throw new ActionFailedException(
                ActionFailureKind.NoMessageBox, $"The active window '{WindowText(window)}' is not a message box.");
        }

        int answering = buttons.Count(entry => entry.Id != HelpId);
        (IntPtr handle, int id, _) = buttons.FirstOrDefault(entry => RoleOf(entry.Id, answering) == button);
        if (handle == IntPtr.Zero || !NativeMethods.IsWindowVisible(handle) || !NativeMethods.IsWindowEnabled(handle))
        {
            string shown = string.Join(
                ", ", buttons.Select(entry => $"'{ControlFinder.WithoutAccelerators(entry.Text)}' ({RoleOf(entry.Id, answering)?.ToString() ?? $"item {entry.Id}"})"));
            throw new ActionFailedException(
                ActionFailureKind.NotFound,
                $"The message box '{WindowText(window)}' has no enabled {button} button; it has {(shown.Length == 0 ? "no buttons" : shown)}.");
        }

        return () => NativeMethods.SendMessage(window, NativeMethods.WmCommand, new IntPtr((NativeMethods.BnClicked << 16) | id), handle);
    }

    private static bool IsMessageBox(IntPtr window, out List<(IntPtr Handle, int Id, string Text)> buttons)
    {
        buttons = [];
        if (window == IntPtr.Zero || ClassName(window) != "#32770")
        {
            return false;
        }

        bool onlyButtonsAndTexts = true;
        bool messageText = false;
        List<(IntPtr Handle, int Id, string Text)> found = [];
        NativeMethods.EnumChildWindows(window, (child, _) =>
        {
            if (NativeMethods.GetParent(child) != window)
            {
                return true;
            }

            string className = ClassName(child);
            int id = NativeMethods.GetDlgCtrlID(child);
            if (string.Equals(className, "Button", StringComparison.OrdinalIgnoreCase))
            {
                found.Add((child, id, WindowText(child)));
            }
            else if (string.Equals(className, "Static", StringComparison.OrdinalIgnoreCase))
            {
                messageText |= id == 0xFFFF;
            }
            else
            {
                onlyButtonsAndTexts = false;
            }

            return true;
        }, IntPtr.Zero);
        buttons = found;
        return onlyButtonsAndTexts && messageText && found.Count > 0;
    }

    /// <summary>The item ID of a message box's Help button, which answers nothing.</summary>
    private const int HelpId = 9;

    /// <summary>The role of a message box button with the item ID <paramref name="id"/> among <paramref name="count"/> buttons other than Help.</summary>
    private static MessageBoxButtonRole? RoleOf(int id, int count) =>
        count == 1 && id == (int)MessageBoxButtonRole.Cancel
            ? MessageBoxButtonRole.OK
            : Enum.IsDefined(typeof(MessageBoxButtonRole), id) ? (MessageBoxButtonRole)id : null;

    private static string ClassName(IntPtr window)
    {
        StringBuilder className = new(256);
        NativeMethods.GetClassName(window, className, className.Capacity);
        return className.ToString();
    }

    private static string WindowText(IntPtr window)
    {
        StringBuilder text = new(256);
        NativeMethods.GetWindowText(window, text, text.Capacity);
        return text.ToString();
    }

    /// <summary>
    /// The element a typed value goes to: the control itself when it is an edit box, else its first child window that
    /// is an edit box. A numeric up-down shows only its buttons in the control view; its edit box is a child window all
    /// the same.
    /// </summary>
    private static AutomationElement EditElementOf(AutomationElement element) =>
        element.Current.ControlType == ControlType.Edit
            ? element
            : EditChild(new IntPtr(element.Current.NativeWindowHandle)) is { } edit && edit != IntPtr.Zero
                ? AutomationElement.FromHandle(edit)
                : element;

    private static IntPtr EditChild(IntPtr window)
    {
        IntPtr found = IntPtr.Zero;
        if (window == IntPtr.Zero)
        {
            return found;
        }

        NativeMethods.EnumChildWindows(window, (child, _) =>
        {
            StringBuilder className = new(256);
            NativeMethods.GetClassName(child, className, className.Capacity);
            if (className.ToString().Contains(".EDIT.", StringComparison.OrdinalIgnoreCase) || className.ToString() == "Edit")
            {
                found = child;
                return false;
            }

            return true;
        }, IntPtr.Zero);
        return found;
    }

    /// <summary>
    /// The process's visible top-level window that was not there before the key press and holds menu items, waiting up
    /// to <see cref="MenuTimeout"/>. A WinForms context menu is such a window; it is found through the window list,
    /// since UI Automation does not list it among the desktop's children.
    /// </summary>
    private static AutomationElement WaitForMenu(ActionContext context, string control, IReadOnlySet<IntPtr> before)
    {
        Condition menuItem = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem);
        Stopwatch timer = Stopwatch.StartNew();
        while (timer.Elapsed < MenuTimeout)
        {
            foreach (IntPtr window in TopLevelWindows(context.ProcessId).Where(window => !before.Contains(window)))
            {
                try
                {
                    AutomationElement candidate = AutomationElement.FromHandle(window);
                    if (candidate.FindFirst(TreeScope.Descendants, menuItem) is not null)
                    {
                        return candidate;
                    }
                }
                catch (ElementNotAvailableException)
                {
                    // A window closing while it is read is not the menu that opens.
                }
            }

            Thread.Sleep(100);
        }

        throw new ActionFailedException(
            ActionFailureKind.NoMenu,
            $"No context menu of '{control}' opened within {MenuTimeout.TotalSeconds:0} s; the app's visible top-level windows are " +
            $"{string.Join(", ", TopLevelWindows(context.ProcessId).Select(Describe))}.");
    }

    /// <summary>The process's visible top-level windows.</summary>
    internal static List<IntPtr> TopLevelWindows(int processId)
    {
        List<IntPtr> windows = [];
        NativeMethods.EnumWindows((window, _) =>
        {
            NativeMethods.GetWindowThreadProcessId(window, out int owner);
            if (owner == processId && NativeMethods.IsWindowVisible(window))
            {
                windows.Add(window);
            }

            return true;
        }, IntPtr.Zero);
        return windows;
    }

    private static string Describe(IntPtr window)
    {
        StringBuilder className = new(256);
        NativeMethods.GetClassName(window, className, className.Capacity);
        return $"{window} ({className})";
    }
}
