using Parity.Capture.Ui;
using Parity.Cases;

namespace Parity.Tests.Fakes;

/// <summary>A window's controls as plain objects: what a find returns, and what the actions did to them.</summary>
internal sealed class FakeControlAccess : IControlAccess
{
    public Dictionary<string, IValueBox> Boxes { get; } = [];

    public Dictionary<string, ControlPress?> Presses { get; } = [];

    /// <summary>The buttons of the message box that is the active window by their role, or none when no message box is.</summary>
    public Dictionary<MessageBoxButtonRole, Action>? MessageBox { get; set; }

    public Dictionary<string, FakeItem> Items { get; } = [];

    public Dictionary<string, FakeMenu> Menus { get; } = [];

    public IValueBox FindValueBox(Func<IntPtr> window, string control) =>
        Boxes.TryGetValue(control, out IValueBox? box) ? box : throw Missing(control);

    public ControlPress? FindPress(Func<IntPtr> window, string control) =>
        Presses.TryGetValue(control, out ControlPress? press) ? press : throw Missing(control);

    public ISelectableItem FindItem(Func<IntPtr> window, string control, string item) =>
        Items.TryGetValue($"{control}={item}", out FakeItem? found) ? found : throw Missing(control);

    /// <summary>A control that is there and opens no menu.</summary>
    public string? WithoutMenu { get; set; }

    public IContextMenu OpenContextMenu(ActionContext context, string control) =>
        control == WithoutMenu
            ? throw new ActionFailedException(ActionFailureKind.NoMenu, $"No context menu of '{control}' opened.")
            : Menus.TryGetValue(control, out FakeMenu? menu) ? menu : throw Missing(control);

    public Action FindMessageBoxButton(IntPtr window, MessageBoxButtonRole button) =>
        MessageBox is null
            ? throw new ActionFailedException(ActionFailureKind.NoMessageBox, "The active window 'Fake' is not a message box.")
            : MessageBox.TryGetValue(button, out Action? press)
                ? press
                : throw new ActionFailedException(ActionFailureKind.NotFound, $"The message box 'Fake' has no enabled {button} button.");

    private static ActionFailedException Missing(string control) =>
        new(ActionFailureKind.NotFound, $"No enabled control '{control}' is on screen in window 'Fake' after 5 s.");
}

internal sealed class FakeValueBox(string value, Func<string, string>? take = null) : IValueBox
{
    public List<string> Calls { get; } = [];

    public string Value { get; private set; } = value;

    public void Focus() => Calls.Add("focus");

    public void Set(string text)
    {
        Calls.Add($"set:{text}");
        Value = take is null ? text : take(text);
    }

    public void LeaveWithTab() => Calls.Add("tab");
}

internal sealed class FakeItem(bool selected, bool selects = true) : ISelectableItem
{
    public int Selections { get; private set; }

    public bool IsSelected { get; private set; } = selected;

    public void Select()
    {
        Selections++;
        IsSelected = selects;
    }

    public void Dispose()
    {
    }
}

internal sealed class FakeMenu(params MenuEntry[] entries) : IContextMenu
{
    public bool Closed { get; private set; }

    public IReadOnlyList<MenuEntry> Entries { get; } = entries;

    /// <summary>The menu as it stands, or none when it cannot be pictured.</summary>
    public ShownMenu? Shown { get; init; }

    public ShownMenu Read() => Shown ?? throw new InvalidOperationException("PrintWindow failed for the window 1.");

    public void Close() => Closed = true;

    /// <summary>A menu that the key to close it does not reach.</summary>
    public bool StaysOpen { get; init; }

    public bool WaitUntilClosed() => Closed && !StaysOpen;
}
