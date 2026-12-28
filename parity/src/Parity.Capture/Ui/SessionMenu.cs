using Parity.Contracts.UiTree;

namespace Parity.Capture.Ui;

/// <summary>
/// The shown context menu of one session. The menu is closed once it is pictured; its picture is pending until the next
/// capture, which shows it where the menu stood; that capture's tree describes it; then it is gone.
/// </summary>
internal sealed class SessionMenu
{
    private Held? _pending;
    private ShownMenu? _captured;

    /// <summary>Whether a menu waits for the capture that shows it.</summary>
    public bool Pending => _pending is not null;

    /// <summary>Keeps a menu of <paramref name="control"/>, which was opened while <paramref name="window"/> was active.</summary>
    public void Hold(string control, ShownMenu menu, IntPtr window)
    {
        Drop();
        _pending = new Held(control, menu, window);
    }

    /// <summary>
    /// The picture <paramref name="take"/> gives of the active window, with the pending menu drawn over it. Another window
    /// that became active since the menu opened fails the capture.
    /// </summary>
    public Bitmap Capture(Func<WindowPicture> take)
    {
        LeaveCaptured();
        if (_pending is not { } held)
        {
            return take().Picture;
        }

        WindowPicture taken = take();
        using (taken.Picture)
        {
            if (taken.Window != held.Window)
            {
                Drop();
                throw new ActionFailedException(
                    ActionFailureKind.NoChange, $"Another window became active after the context menu of '{held.Control}' opened.");
            }

            Bitmap composed = TooltipPicture.Compose(taken.Picture, taken.Bounds, held.Menu.Picture, held.Menu.Bounds.Location);
            Drop();
            _captured = held.Menu;
            return composed;
        }
    }

    /// <summary>The tree of the captured window, with the menu its picture shows as a node under the root and its items under it.</summary>
    public IReadOnlyList<UiNode> Describe(IReadOnlyList<UiNode> tree)
    {
        if (_captured is not { } menu)
        {
            return tree;
        }

        int parent = tree.Count;
        return
        [
            .. tree,
            Node(0, menu.AutomationId, string.Empty, "ControlType.Menu", menu.ClassName, true, menu.Bounds),
            .. menu.Items.Select(item => Node(parent, string.Empty, item.Name, "ControlType.MenuItem", string.Empty, item.Enabled, item.Bounds)),
        ];
    }

    /// <summary>Forgets a menu whose capture is taken; a pending one stays.</summary>
    public void LeaveCaptured() => _captured = null;

    /// <summary>Forgets the menu, pictured or pending.</summary>
    public void Drop()
    {
        _pending?.Menu.Picture.Dispose();
        _pending = null;
        _captured = null;
    }

    private static UiNode Node(int parent, string automationId, string name, string controlType, string className, bool enabled, Rectangle bounds) => new()
    {
        Parent = parent,
        AutomationId = automationId,
        Name = name,
        ControlType = controlType,
        ClassName = className,
        Enabled = enabled,
        Bounds = new UiBounds { X = bounds.X, Y = bounds.Y, Width = bounds.Width, Height = bounds.Height },
    };

    private sealed record Held(string Control, ShownMenu Menu, IntPtr Window);
}
