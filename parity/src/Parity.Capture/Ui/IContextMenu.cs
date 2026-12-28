namespace Parity.Capture.Ui;

/// <summary>A context menu that is open.</summary>
internal interface IContextMenu
{
    IReadOnlyList<MenuEntry> Entries { get; }

    /// <summary>The menu as it stands on screen, with its picture, which the caller disposes.</summary>
    ShownMenu Read();

    void Close();

    /// <summary>Whether the menu's window goes from the screen, waiting a moment for it.</summary>
    bool WaitUntilClosed();
}

/// <summary>A menu item by its name without accelerators, and how to invoke it; none when it cannot be invoked.</summary>
internal sealed record MenuEntry(string Name, Action? Invoke);

/// <summary>
/// An open menu: the automation ID of its window, which for a WinForms menu is the name the window answers with, its
/// class name, its rectangle on the screen, its own items in order and its picture as the window paints itself.
/// </summary>
internal sealed record ShownMenu(string AutomationId, string ClassName, Rectangle Bounds, IReadOnlyList<ShownMenuItem> Items, Bitmap Picture);

/// <summary>An item a menu shows: its name without accelerators and its rectangle on the screen.</summary>
internal sealed record ShownMenuItem(string Name, bool Enabled, Rectangle Bounds);
