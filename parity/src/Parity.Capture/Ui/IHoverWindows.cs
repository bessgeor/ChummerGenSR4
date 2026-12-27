namespace Parity.Capture.Ui;

/// <summary>What a hover reads of the app's windows. Rectangles and points are on the screen.</summary>
internal interface IHoverWindows
{
    /// <summary>
    /// Where a hover on the control can rest: one area for each control of the name, found as a click finds them and in
    /// that order, so a missing one fails with <see cref="ActionFailureKind.NotFound"/>. A tree view has the area of its
    /// selected node, and none when no selected node is on screen.
    /// </summary>
    IReadOnlyList<HoverArea> FindHoverAreas(Func<IntPtr> window, string control);

    /// <summary>The visible bounds of a window.</summary>
    Rectangle VisibleBounds(IntPtr window);

    /// <summary>
    /// Whether the mouse at the point reaches the control: the window there is the control's own or one inside it, not one
    /// that covers it, nor what lies where it would be had its panel not scrolled it out.
    /// </summary>
    bool Reaches(IntPtr control, Point point);

    /// <summary>Whether the point lies on the tree's selected node, as the tree itself finds the node there.</summary>
    bool OnSelectedNode(IntPtr tree, Point point);

    /// <summary>The process's visible top-level tooltip windows.</summary>
    IReadOnlyList<TooltipWindow> Tooltips(int processId);

    /// <summary>The tooltip window as it paints itself, transparent outside its window region.</summary>
    Bitmap Picture(TooltipWindow tooltip);
}

/// <summary>
/// A rectangle of a control on the screen, with the control's window; for a tree view's selected node, with the node's
/// name too, and what its rectangle was worked out from, for a failure to tell.
/// </summary>
internal sealed record HoverArea(Rectangle Bounds, IntPtr Control, string? Node = null, string? Measured = null);

/// <summary>A tooltip on the screen.</summary>
internal sealed record TooltipWindow(IntPtr Handle, Rectangle Bounds, string Text, string ClassName);
