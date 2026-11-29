namespace Parity.Capture.Ui;

/// <summary>Why an action failed, as <c>coverage.json</c> records it.</summary>
internal enum ActionFailureKind
{
    /// <summary>The action would change nothing, or changed nothing it should have.</summary>
    NoChange,

    /// <summary>No such control, tab or message box button.</summary>
    NotFound,

    /// <summary>The control does not take the action.</summary>
    WrongType,

    /// <summary>No context menu opened.</summary>
    NoMenu,

    /// <summary>No such list, combo box, tree or menu item.</summary>
    NoItem,

    /// <summary>The active window is not a message box.</summary>
    NoMessageBox,

    Timeout,

    /// <summary>The window or the app closed, or a UI Automation element the action was using is no longer available.</summary>
    WindowGone,

    Other,
}
