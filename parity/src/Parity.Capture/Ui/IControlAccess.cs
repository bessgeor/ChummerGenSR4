using Parity.Cases;

namespace Parity.Capture.Ui;

/// <summary>
/// How the controls of the active window are found and operated; each find fails with an <see cref="ActionFailedException"/>
/// of kind <see cref="ActionFailureKind.NotFound"/> when the control is missing.
/// </summary>
internal interface IControlAccess
{
    /// <summary>The edit box of the control; fails with <see cref="ActionFailureKind.WrongType"/> when the control has no editable value.</summary>
    IValueBox FindValueBox(Func<IntPtr> window, string control);

    /// <summary>What presses the button, toggles the check box or selects the radio button, or none when the control takes none of these.</summary>
    ControlPress? FindPress(Func<IntPtr> window, string control);

    /// <summary>The item named <paramref name="item"/> among the control's descendants; fails with <see cref="ActionFailureKind.NoItem"/> when there is none.</summary>
    ISelectableItem FindItem(Func<IntPtr> window, string control, string item);

    /// <summary>Focuses the control, presses the context menu key and waits for the menu that opens; fails with <see cref="ActionFailureKind.NoMenu"/> when none opens.</summary>
    IContextMenu OpenContextMenu(ActionContext context, string control);

    /// <summary>
    /// What presses the button with the role <paramref name="button"/> of the message box <paramref name="window"/>; fails with
    /// <see cref="ActionFailureKind.NoMessageBox"/> when the window is not a standard message box and with
    /// <see cref="ActionFailureKind.NotFound"/> when it has no enabled button with that role.
    /// </summary>
    Action FindMessageBoxButton(IntPtr window, MessageBoxButtonRole button);
}

/// <summary>
/// How a control is pressed. A radio button has <paramref name="Selected"/>, which tells whether it is selected; a button
/// or check box has none.
/// </summary>
internal sealed record ControlPress(Action Press, Func<bool>? Selected = null);
