namespace Parity.Capture.Ui;

/// <summary>
/// Rests the pointer on a control of the active window until its tooltip shows, and takes the tooltip's picture then.
/// Windows and the app take a tooltip down again after some seconds, a tree's sooner than a balloon: a capture therefore
/// raises it once more. A hover that shows no tooltip fails as one that changed nothing, with the pointer back where it
/// was.
/// </summary>
internal sealed class HoverActions(IHoverPointer pointer, IHoverWindows windows, StillPicture still, TimeProvider time)
{
    public static readonly TimeSpan TooltipTimeout = TimeSpan.FromSeconds(5);

    /// <summary>How long the resting pointer is given to raise a tooltip before it is brought there again.</summary>
    public static readonly TimeSpan Attempt = TimeSpan.FromMilliseconds(1500);
    public static readonly TimeSpan Poll = TimeSpan.FromMilliseconds(50);

    /// <summary>Between two moves onto the control: short, so that all of them fit in the delay before a tooltip shows.</summary>
    public static readonly TimeSpan MovePause = TimeSpan.FromMilliseconds(50);

    /// <summary>
    /// How long the pointer stays away before it comes to the control. A tooltip notices by a timer that the mouse has
    /// left, and until then it holds on to its tool and does not show for it again.
    /// </summary>
    public static readonly TimeSpan Away = TimeSpan.FromMilliseconds(500);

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
            if (visible.Contains(point) && Reaches(area, point))
            {
                (TooltipWindow tooltip, Bitmap picture) = Rest(control, area, point, spot, context.ProcessId);
                return new Hover(control, window, area, point, spot, context.ProcessId, tooltip, picture);
            }
        }

        throw new ActionFailedException(
            ActionFailureKind.Other,
            $"The mouse does not reach the middle of '{control}' on the app's active window: it is outside it, scrolled out of its panel "
            + $"or covered, or a tree's selected node is not there. The pointer is not moved there. {areas[0].Measured}");
    }

    public void EnsureResting(Hover hover) => pointer.EnsureAt(hover.Point);

    /// <summary>Whether the mouse at the point reaches what the area is of: a tree's other rows are not its selected node.</summary>
    private bool Reaches(HoverArea area, Point point) =>
        windows.Reaches(area.Control, point) && (area.Node is null || windows.OnSelectedNode(area.Control, point));

    /// <summary>
    /// The hover with its tooltip raised once more and pictured again, also while the one before still shows: whether it
    /// does depends on how long the capture took, which the picture must not tell. It is not raised when the mouse no
    /// longer reaches the control, as what showed then would be another's.
    /// </summary>
    public Hover Renew(Hover hover)
    {
        EnsureResting(hover);
        // One still up is taken down first: it can lie over the control.
        if (windows.Tooltips(hover.ProcessId).Contains(hover.Tooltip))
        {
            pointer.MoveTo(hover.Spot);
            AwaitNoTooltip(hover.ProcessId);
        }

        if (!Reaches(hover.Area, hover.Point))
        {
            throw new ActionFailedException(
                ActionFailureKind.Other,
                $"The tooltip of '{hover.Control}' closed and the mouse no longer reaches the control, so it is not raised again.");
        }

        (TooltipWindow tooltip, Bitmap picture) = Rest(hover.Control, hover.Area, hover.Point, hover.Spot, hover.ProcessId);
        hover.Picture.Dispose();
        return hover with { Tooltip = tooltip, Picture = picture };
    }

    /// <summary>Moves the pointer back to where it rests between actions and lets the tooltip's picture go.</summary>
    public void Leave(Hover hover)
    {
        hover.Picture.Dispose();
        pointer.MoveTo(hover.Spot);
    }

    /// <summary>
    /// Brings the pointer from the spot onto the point and gives the tooltip that shows there, with its picture. A failure
    /// leaves the pointer on the spot.
    /// </summary>
    private (TooltipWindow Tooltip, Bitmap Picture) Rest(string control, HoverArea area, Point point, Point spot, int processId)
    {
        pointer.MoveTo(spot);
        try
        {
            TooltipWindow tooltip = Raise(control, area, point, spot, processId);
            // A tree shows the name of a node it cuts off as a tooltip, which is none the app gave the node.
            if (area.Node is { } node && Plain(tooltip.Text) == Plain(node))
            {
                throw new ActionFailedException(
                    ActionFailureKind.NoChange,
                    $"The tooltip on '{control}' only repeats the name of its selected node: the node has no tooltip text.");
            }

            return (tooltip, Picture(control, tooltip, point, processId));
        }
        catch
        {
            pointer.MoveTo(spot);
            throw;
        }
    }

    /// <summary>The tooltip with a text that shows with the pointer on the point; one whose text cannot be read never passes.</summary>
    private TooltipWindow Raise(string control, HoverArea area, Point point, Point spot, int processId)
    {
        // A tooltip still up from before would pass for this one.
        if (!AwaitNoTooltip(processId))
        {
            throw new ActionFailedException(ActionFailureKind.Other, $"A tooltip stays up with the pointer away from '{control}'.");
        }

        // Windows without a text that are up already say nothing about what the control shows.
        HashSet<IntPtr> before = [.. windows.Tooltips(processId).Select(tooltip => tooltip.Handle)];
        bool unread = false;
        long start = time.GetTimestamp();
        while (true)
        {
            ComeToRest(point);
            TooltipWindow? shown = Await(
                () =>
                {
                    pointer.EnsureAt(point);
                    IReadOnlyList<TooltipWindow> up = windows.Tooltips(processId);
                    unread |= up.Any(tooltip => tooltip.Text.Length == 0 && !before.Contains(tooltip.Handle));
                    return up.FirstOrDefault(tooltip => tooltip.Text.Length > 0);
                },
                Attempt);
            if (shown is not null)
            {
                return shown;
            }

            if (time.GetElapsedTime(start) >= TooltipTimeout)
            {
                throw new ActionFailedException(
                    ActionFailureKind.NoChange,
                    unread
                        ? $"A tooltip window showed with the pointer on '{control}', but its text could not be read."
                        // The rectangle tells whether its middle can miss what has the tooltip, as a tree node's label.
                        : $"No tooltip window showed within {TooltipTimeout.TotalSeconds:0} s of resting on '{control}', in the middle of {area.Bounds}. {area.Measured}");
            }

            pointer.MoveTo(spot);
        }
    }

    /// <summary>
    /// Brings the pointer onto the point as a hand brings a mouse there: in several moves with a pause before each, so that
    /// the app reads each one. Windows gives a window only the latest of the moves it has not read yet, and a tree view may
    /// need a move over a node the pointer is already on before it shows that node's tooltip.
    /// </summary>
    private void ComeToRest(Point point)
    {
        Sleep(Away);
        for (int left = 2; left >= 0; left--)
        {
            Sleep(MovePause);
            pointer.MoveTo(new Point(point.X - left, point.Y));
        }
    }

    /// <summary>The tooltip's picture once two pictures of it are equal, as it fades in; it must still be up after that.</summary>
    private Bitmap Picture(string control, TooltipWindow tooltip, Point point, int processId)
    {
        still.Wait(() => windows.Picture(tooltip), Sleep);
        Bitmap picture = windows.Picture(tooltip);
        try
        {
            pointer.EnsureAt(point);
            return windows.Tooltips(processId).Contains(tooltip)
                ? picture
                : throw new ActionFailedException(ActionFailureKind.NoChange, $"The tooltip of '{control}' did not stay up for its picture.");
        }
        catch
        {
            picture.Dispose();
            throw;
        }
    }

    private bool AwaitNoTooltip(int processId) => Await(
        () => windows.Tooltips(processId).All(tooltip => tooltip.Text.Length == 0) ? true : (bool?)null, TooltipTimeout) is not null;

    /// <summary>Without ampersands, which a tooltip may take for the mark of an accelerator and drop.</summary>
    private static string Plain(string text) => text.Replace("&", string.Empty, StringComparison.Ordinal).Trim();

    private T? Await<T>(Func<T?> found, TimeSpan timeout)
    {
        long start = time.GetTimestamp();
        while (true)
        {
            T? value = found();
            if (value is not null || time.GetElapsedTime(start) >= timeout)
            {
                return value;
            }

            Sleep(Poll);
        }
    }
}

/// <summary>A pointer resting on a control, with the tooltip that showed and the picture taken of it then.</summary>
internal sealed record Hover(
    string Control, IntPtr Window, HoverArea Area, Point Point, Point Spot, int ProcessId, TooltipWindow Tooltip, Bitmap Picture)
{
    /// <summary>The window of the hovered control.</summary>
    public IntPtr Target => Area.Control;
}
