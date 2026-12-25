using Parity.Contracts.UiTree;

namespace Parity.Capture.Ui;

/// <summary>A picture of a window, with the window and the visible bounds it was taken of.</summary>
internal sealed record WindowPicture(Bitmap Picture, Rectangle Bounds, IntPtr Window);

/// <summary>
/// The hover of one session. It is pending until the next capture, which shows its tooltip; that capture's tree
/// describes the tooltip; then the pointer goes back and the hover is gone.
/// </summary>
internal sealed class SessionHover(HoverActions actions)
{
    private Hover? _hover;
    private TooltipWindow? _pictured;

    /// <summary>Where the pointer rests, or null while there is no hover.</summary>
    public Point? Resting => _hover?.Point;

    public void Start(ActionContext context, string control, Point spot)
    {
        Leave();
        _hover = actions.Start(context, control, spot);
    }

    /// <summary>
    /// The picture <paramref name="take"/> gives of the active window, with the pending hover's tooltip drawn over it. A
    /// tooltip that is gone by then, as one that timed out is, is raised once more.
    /// </summary>
    public Bitmap Capture(Func<WindowPicture> take)
    {
        LeaveCaptured();
        if (_hover is not { } hover)
        {
            return take().Picture;
        }

        for (bool raised = false; ; raised = true)
        {
            // Raising the tooltip again would hide that somebody moved the pointer.
            actions.EnsureResting(hover);
            WindowPicture taken = take();
            using (taken.Picture)
            {
                if (taken.Window != hover.Window)
                {
                    Leave();
                    throw new ActionFailedException(ActionFailureKind.NoChange, $"Another window became active after the pointer rested on '{hover.Control}'.");
                }

                if (actions.Compose(hover, taken.Picture, taken.Bounds) is { } composed)
                {
                    _pictured = composed.Tooltip;
                    return composed.Picture;
                }
            }

            if (raised)
            {
                Leave();
                throw new ActionFailedException(ActionFailureKind.NoChange, $"The tooltip of '{hover.Control}' did not stay up for the capture.");
            }

            // A raise that fails has taken the pointer back already, so the hover is gone with it.
            _hover = null;
            hover = hover with { Tooltip = actions.Raise(hover) };
            _hover = hover;
        }
    }

    /// <summary>The tree of the captured window, with the tooltip its picture shows as one more node under the root.</summary>
    public IReadOnlyList<UiNode> Describe(IReadOnlyList<UiNode> tree) => _pictured is not { } tooltip
        ? tree
        :
        [
            .. tree,
            new UiNode
            {
                Parent = 0,
                AutomationId = string.Empty,
                Name = tooltip.Text,
                ControlType = "ControlType.ToolTip",
                ClassName = tooltip.ClassName,
                Enabled = true,
                Bounds = new UiBounds { X = tooltip.Bounds.X, Y = tooltip.Bounds.Y, Width = tooltip.Bounds.Width, Height = tooltip.Bounds.Height },
            },
        ];

    /// <summary>Ends a hover whose capture is taken; a pending one stays.</summary>
    public void LeaveCaptured()
    {
        if (_pictured is not null)
        {
            Leave();
        }
    }

    /// <summary>Moves the pointer back and forgets the hover.</summary>
    public void Leave()
    {
        Hover? hover = _hover;
        _hover = null;
        _pictured = null;
        if (hover is not null)
        {
            actions.Leave(hover);
        }
    }
}
