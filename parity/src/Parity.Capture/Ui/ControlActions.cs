using Parity.Cases;

namespace Parity.Capture.Ui;

/// <summary>
/// Edits values, presses buttons, selects items, invokes context menu items and answers message boxes of the active
/// window, never with the pointer. Each check that the action changed something is part of it, and each failure it
/// detects names its <see cref="ActionFailureKind"/>.
/// </summary>
internal sealed class ControlActions(IControlAccess access)
{
    /// <summary>
    /// Sets the text of a text box, or of the edit box of a numeric up-down or combo box, and leaves the control with
    /// Tab, so a control that takes its value when it loses focus takes it. Fails when nothing changes or the control
    /// does not hold exactly the value afterwards.
    /// </summary>
    public void SetValue(ActionContext context, string control, string value)
    {
        IValueBox box = access.FindValueBox(context.ActiveWindow, control);
        string before = box.Value;
        if (string.Equals(before, value, StringComparison.Ordinal))
        {
            throw new ActionFailedException(
                ActionFailureKind.NoChange, $"'{control}' already holds '{value}', so setting it would change nothing.");
        }

        box.Focus();
        if (context.Caller.Run($"setValue:{control}", () => box.Set(value), context.CurrentWindow, DialogSafeCaller.Timeout))
        {
            box.LeaveWithTab();
        }

        context.Settle();
        string after = box.Value;
        if (!string.Equals(after, value, StringComparison.Ordinal))
        {
            throw new ActionFailedException(
                string.Equals(after, before, StringComparison.Ordinal) ? ActionFailureKind.NoChange : ActionFailureKind.Other,
                $"'{control}' holds '{after}' after it was set to '{value}'.");
        }
    }

    /// <summary>
    /// Invokes a button, toggles a check box or selects a radio button. A radio button must not be selected before and,
    /// when the call returned, must be selected afterwards.
    /// </summary>
    public void Click(ActionContext context, string control)
    {
        ControlPress press = access.FindPress(context.ActiveWindow, control)
            ?? throw new ActionFailedException(ActionFailureKind.WrongType, $"'{control}' can be neither invoked, toggled nor selected.");
        if (press.Selected?.Invoke() == true)
        {
            throw new ActionFailedException(
                ActionFailureKind.NoChange, $"The radio button '{control}' is already selected, so selecting it would change nothing.");
        }

        bool returned = context.Caller.Run($"click:{control}", press.Press, context.CurrentWindow, DialogSafeCaller.Timeout);
        context.Settle();
        if (returned && press.Selected is { } selected && !selected())
        {
            throw new ActionFailedException(ActionFailureKind.NoChange, $"The radio button '{control}' is not selected after selecting it.");
        }
    }

    /// <summary>Selects the item named <paramref name="item"/> among the control's descendants; it must not be selected before and must be after.</summary>
    public void SelectItem(ActionContext context, string control, string item)
    {
        using ISelectableItem target = access.FindItem(context.ActiveWindow, control, item);
        if (target.IsSelected)
        {
            throw new ActionFailedException(
                ActionFailureKind.NoChange, $"'{item}' is already selected in '{control}', so selecting it would change nothing.");
        }

        context.Caller.Run($"selectItem:{control}={item}", target.Select, context.CurrentWindow, DialogSafeCaller.Timeout);
        context.Settle();
        if (!target.IsSelected)
        {
            throw new ActionFailedException(ActionFailureKind.NoChange, $"'{item}' is not selected in '{control}' after selecting it.");
        }
    }

    /// <summary>
    /// Opens the control's context menu and invokes the menu item named <paramref name="item"/>. A menu without that
    /// item is closed before the action fails.
    /// </summary>
    public void ContextMenu(ActionContext context, string control, string item)
    {
        IContextMenu menu = access.OpenContextMenu(context, control);
        Action? invoke = menu.Entries.FirstOrDefault(entry => string.Equals(entry.Name, item, StringComparison.Ordinal))?.Invoke;
        if (invoke is null)
        {
            string names = string.Join(", ", menu.Entries.Select(entry => $"'{entry.Name}'"));
            menu.Close();
            throw new ActionFailedException(
                ActionFailureKind.NoItem,
                $"The context menu of '{control}' has no item '{item}' that can be invoked; it has {(names.Length == 0 ? "no items" : names)}.");
        }

        context.Caller.Run($"contextMenu:{control}={item}", invoke, context.CurrentWindow, DialogSafeCaller.Timeout);
        context.Settle();
    }

    /// <summary>
    /// Opens the control's context menu, reads and pictures it and closes it again with nothing invoked; the caller
    /// disposes the picture. A menu that cannot be read or pictured is closed before the action fails, and the action
    /// fails when the menu stays on screen after it was closed.
    /// </summary>
    public ShownMenu ShowMenu(ActionContext context, string control)
    {
        IContextMenu menu = access.OpenContextMenu(context, control);
        ShownMenu shown;
        try
        {
            shown = menu.Read();
        }
        catch
        {
            menu.Close();
            throw;
        }

        try
        {
            menu.Close();
            context.Settle();
            if (!menu.WaitUntilClosed())
            {
                throw new ActionFailedException(
                    ActionFailureKind.Other, $"The context menu of '{control}' is still on screen after Escape was pressed to close it.");
            }
        }
        catch
        {
            shown.Picture.Dispose();
            throw;
        }

        return shown;
    }

    /// <summary>
    /// Presses the button with the role <paramref name="button"/> of the message box that is the active window. A window
    /// that is no message box, or a message box without that button, is left open and the action fails.
    /// </summary>
    public void AnswerMessageBox(ActionContext context, MessageBoxButtonRole button)
    {
        Action press = access.FindMessageBoxButton(context.ActiveWindow(), button);
        context.Caller.Run($"answerMessageBox:{button}", press, context.CurrentWindow, DialogSafeCaller.Timeout);
        context.Settle();
    }
}
