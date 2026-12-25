namespace Parity.Capture.Ui;

/// <summary>
/// Rests the pointer on a control of the active window until its tooltip shows, and draws the tooltip into a picture of
/// that window. A hover that shows no tooltip fails as one that changed nothing, with the pointer back where it was.
/// </summary>
internal sealed class HoverActions(IHoverPointer pointer, IHoverWindows windows, StillPicture still, TimeProvider time)
{
    public static readonly TimeSpan TooltipTimeout = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan Poll = TimeSpan.FromMilliseconds(50);

    public Action<TimeSpan> Sleep { get; init; } = Thread.Sleep;

    /// <summary>
    /// Rests the pointer in the middle of the first control of the name whose middle is inside the active window and is
    /// reached there by the mouse; with none it is not moved, as the tooltip that showed would be another's.
    /// <paramref name="spot"/> is where the pointer goes back to.
    /// </summary>
    public Hover Start(ActionContext context, string control, Point spot)
    {
        IReadOnlyList<HoverArea> areas = windows.FindHoverAreas(context.ActiveWindow, control);
        if (areas.Count == 0)
        {
            throw new ActionFailedException(ActionFailureKind.NoItem, $"The tree '{control}' has no selected node on screen to hover.");
        }

        IntPtr window = context.ActiveWindow();
        Rectangle visible = windows.VisibleBounds(window);
        // The balloon of the hover before may still be closing over this control.
        AwaitNoTooltip(context.ProcessId);
        foreach (HoverArea area in areas)
        {
            Point point = new(area.Bounds.Left + area.Bounds.Width / 2, area.Bounds.Top + area.Bounds.Height / 2);
            if (visible.Contains(point) && windows.Reaches(area.Control, point))
            {
                Hover hover = new(control, window, area.Control, point, spot, context.ProcessId, Node: area.Node);
                return hover with { Tooltip = Raise(hover) };
            }
        }

        throw NotReached(control);
    }

    /// <summary>Takes the pointer off the control and rests it there again, and returns the tooltip that shows then.</summary>
    public TooltipWindow Raise(Hover hover)
    {
        pointer.MoveTo(hover.Spot);
        // A tooltip still up from before would pass for this one.
        if (!AwaitNoTooltip(hover.ProcessId))
        {
            throw new ActionFailedException(ActionFailureKind.Other, $"A tooltip stays up with the pointer away from '{hover.Control}'.");
        }

        // Again for a tooltip raised once more: something else can have come to the point since.
        if (!windows.Reaches(hover.Target, hover.Point))
        {
            throw NotReached(hover.Control);
        }

        // Onto the point from beside it, so that the app sees the mouse move.
        pointer.MoveTo(new Point(hover.Point.X - 1, hover.Point.Y));
        pointer.MoveTo(hover.Point);
        TooltipWindow? tooltip = Await(() =>
        {
            pointer.EnsureAt(hover.Point);
            return Tooltips(hover.ProcessId).FirstOrDefault();
        });
        if (tooltip is null)
        {
            pointer.MoveTo(hover.Spot);
            throw new ActionFailedException(
                ActionFailureKind.NoChange, $"No tooltip showed within {TooltipTimeout.TotalSeconds:0} s of resting on '{hover.Control}'.");
        }

        // A tree shows the name of a node it cuts off as a tooltip, which is none the app gave the node.
        if (hover.Node is { } node && Plain(tooltip.Text) == Plain(node))
        {
            pointer.MoveTo(hover.Spot);
            throw new ActionFailedException(
                ActionFailureKind.NoChange,
                $"The tooltip on '{hover.Control}' only repeats the name of its selected node: the node has no tooltip text.");
        }

        return tooltip;
    }

    /// <summary>
    /// The picture of the hover's window with its tooltip drawn over it, once two pictures of the tooltip are equal; null
    /// when the tooltip is not up before and after that.
    /// </summary>
    public (Bitmap Picture, TooltipWindow Tooltip)? Compose(Hover hover, Bitmap window, Rectangle bounds)
    {
        pointer.EnsureAt(hover.Point);
        if (Up(hover) is not { } tooltip)
        {
            return null;
        }

        still.Wait(() => windows.Picture(tooltip), Sleep);
        using Bitmap picture = windows.Picture(tooltip);
        pointer.EnsureAt(hover.Point);
        return Up(hover) == tooltip ? (TooltipPicture.Compose(window, bounds, picture, tooltip.Bounds.Location), tooltip) : null;
    }

    public void EnsureResting(Hover hover) => pointer.EnsureAt(hover.Point);

    /// <summary>Moves the pointer back to where it rests between actions.</summary>
    public void Leave(Hover hover) => pointer.MoveTo(hover.Spot);

    private TooltipWindow? Up(Hover hover) => Tooltips(hover.ProcessId).FirstOrDefault(tooltip => tooltip.Handle == hover.Tooltip!.Handle);

    /// <summary>The app's tooltips that say something.</summary>
    private List<TooltipWindow> Tooltips(int processId) => [.. windows.Tooltips(processId).Where(tooltip => tooltip.Text.Length > 0)];

    private bool AwaitNoTooltip(int processId) => Await(() => Tooltips(processId).Count == 0 ? true : (bool?)null) is not null;

    /// <summary>Without ampersands, which a tooltip may take for the mark of an accelerator and drop.</summary>
    private static string Plain(string text) => text.Replace("&", string.Empty, StringComparison.Ordinal).Trim();

    private static ActionFailedException NotReached(string control) => new(
        ActionFailureKind.Other,
        $"The mouse does not reach the middle of '{control}' on the app's active window: it is outside it, scrolled out of its panel "
        + "or covered. The pointer is not moved there.");

    private T? Await<T>(Func<T?> found)
    {
        long start = time.GetTimestamp();
        while (true)
        {
            T? value = found();
            if (value is not null || time.GetElapsedTime(start) >= TooltipTimeout)
            {
                return value;
            }

            Sleep(Poll);
        }
    }
}

/// <summary>
/// A pointer resting on a control: on which window, on which control of it, where, where it goes back to, the tooltip
/// that showed, and on a tree view the name of the node it rests on.
/// </summary>
internal sealed record Hover(
    string Control, IntPtr Window, IntPtr Target, Point Point, Point Spot, int ProcessId, TooltipWindow? Tooltip = null, string? Node = null);
