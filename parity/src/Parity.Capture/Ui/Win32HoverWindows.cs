using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>The hovered control through UI Automation, and the tooltip windows through the window list and <c>PrintWindow</c>.</summary>
internal sealed class Win32HoverWindows(ControlFinder finder, WindowGeometry geometry) : IHoverWindows
{
    public IReadOnlyList<HoverArea> FindHoverAreas(Func<IntPtr> window, string control)
    {
        // All that UI Automation is asked comes first, then every measure, in the pixels the thread had before.
        List<(IntPtr, System.Windows.Rect, string?)?> found = KeepingPixels(() => finder.FindEach(window, control).Select(Ask).ToList());
        return [.. found.OfType<(IntPtr, System.Windows.Rect, string?)>().Select(AreaOf).OfType<HoverArea>()];
    }

    /// <summary>
    /// What UI Automation is asked, which can leave the asking thread in other pixels than it had: the pointer and every
    /// later measure would be in those.
    /// </summary>
    internal static T KeepingPixels<T>(Func<T> ask)
    {
        IntPtr awareness = NativeMethods.GetThreadDpiAwarenessContext();
        try
        {
            return ask();
        }
        finally
        {
            NativeMethods.SetThreadDpiAwarenessContext(awareness);
        }
    }

    /// <summary>The element's window and rectangle, and a tree's selected node; null for a tree with none on screen.</summary>
    private static (IntPtr Window, System.Windows.Rect Area, string? Node)? Ask(AutomationElement element)
    {
        // A tree's node has no window of its own: the mouse reaches it through the tree's.
        IntPtr handle = element.Current.NativeWindowHandle;
        if (element.Current.ControlType != ControlType.Tree)
        {
            return (handle, element.Current.BoundingRectangle, null);
        }

        AutomationElement? node = element.FindFirst(
            TreeScope.Descendants,
            new AndCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TreeItem),
                new PropertyCondition(SelectionItemPattern.IsSelectedProperty, true)));
        return node is null || node.Current.IsOffscreen ? null : (handle, System.Windows.Rect.Empty, node.Current.Name);
    }

    private HoverArea? AreaOf((IntPtr Window, System.Windows.Rect Area, string? Node) found)
    {
        (IntPtr handle, System.Windows.Rect area, string? node) = found;
        if (node is not null)
        {
            // The node's place is asked of the tree: UI Automation can give it in either pixels of a window Windows scales.
            (Rectangle onScreen, Rectangle inTree) = NodeOnScreen(handle);
            return new HoverArea(onScreen, handle, node, $"The node is at {inTree} in its tree. {Measures(handle)}");
        }

        // So can a control's, whose window tells it in the thread's. Without a window the mouse does not reach it anyway.
        if (handle != IntPtr.Zero)
        {
            return new HoverArea(geometry.GetWindowRectangle(handle), handle);
        }

        return area.IsEmpty
            ? null
            : new HoverArea(
                new Rectangle((int)Math.Round(area.X), (int)Math.Round(area.Y), (int)Math.Round(area.Width), (int)Math.Round(area.Height)),
                handle);
    }

    /// <summary>
    /// The node's place in the tree's own pixels, then the window and its client corner in this thread's, which the pointer
    /// moves in. The window's two sizes give the scale, as they do for a captured picture: no point is converted here, as
    /// <c>LogicalToPhysicalPointForPerMonitorDPI</c> refused one of a tree on a screen at 200 %.
    /// </summary>
    private (Rectangle OnScreen, Rectangle InTree) NodeOnScreen(IntPtr tree)
    {
        (Rectangle own, Rectangle node) = geometry.InPixelsOf(tree, () => (geometry.GetWindowRectangle(tree), SelectedNode(tree)));
        return (TreeNodeArea.OnScreen(node, Corner(tree), geometry.GetWindowRectangle(tree).Size, own.Size), node);
    }

    /// <summary>What tells wrong pixels from a wrong place: the window as this thread and as itself measure it.</summary>
    private string Measures(IntPtr window) =>
        $"The window {window} is at {geometry.GetWindowRectangle(window)} to this thread, of awareness "
        + $"{Awareness(NativeMethods.GetThreadDpiAwarenessContext())}, and at {geometry.GetRenderedWindowRectangle(window)} to itself, "
        + $"of awareness {Awareness(NativeMethods.GetWindowDpiAwarenessContext(window))}.";

    private static int Awareness(IntPtr context) => NativeMethods.GetAwarenessFromDpiAwarenessContext(context);

    private static Point Corner(IntPtr window)
    {
        NativeMethods.PointStruct corner = default;
        return NativeMethods.ClientToScreen(window, ref corner)
            ? new Point(corner.X, corner.Y)
            : throw new InvalidOperationException($"ClientToScreen failed for the tree window {window}.");
    }

    private static IntPtr Selected(IntPtr tree) =>
        NativeMethods.SendMessage(tree, NativeMethods.TvmGetNextItem, NativeMethods.TvgnCaret, IntPtr.Zero);

    /// <summary>The selected node's label as the tree has it, from the corner of its client area and in its own pixels.</summary>
    private static Rectangle SelectedNode(IntPtr tree)
    {
        using AppMemory memory = new(tree, Marshal.SizeOf<NativeMethods.Rect>());
        IntPtr selected = Selected(tree);
        // TVM_GETITEMRECT takes the node's handle in the first bytes of the rectangle it fills.
        if (selected == IntPtr.Zero
            || !(memory.Is32Bit ? memory.TryWrite((int)selected.ToInt64()) : memory.TryWrite(selected.ToInt64()))
            || NativeMethods.SendMessage(tree, NativeMethods.TvmGetItemRect, 1, memory.Address) == IntPtr.Zero)
        {
            throw new ActionFailedException(ActionFailureKind.Other, $"The window {tree} does not tell where its selected node is.");
        }

        NativeMethods.Rect node = memory.Read<NativeMethods.Rect>();
        return Rectangle.FromLTRB(node.Left, node.Top, node.Right, node.Bottom);
    }

    /// <summary>
    /// The point reaches the tree's pixels by Windows' own conversion, not by the scale its node was placed with, which
    /// would cancel a wrong one out. A conversion Windows refuses fails as itself, not as a point off the node.
    /// </summary>
    public bool OnSelectedNode(IntPtr tree, Point point)
    {
        NativeMethods.PointStruct logical = new() { X = point.X, Y = point.Y };
        if (!NativeMethods.PhysicalToLogicalPointForPerMonitorDPI(tree, ref logical))
        {
            throw new ActionFailedException(
                ActionFailureKind.Other,
                $"PhysicalToLogicalPointForPerMonitorDPI refused {point}, so whether it is on the selected node is unknown. {Measures(tree)}");
        }

        return geometry.InPixelsOf(tree, () =>
        {
            Point own = Corner(tree);
            // A TVHITTESTINFO, of which the point alone is filled in: the node found is what the message returns.
            using AppMemory memory = new(tree, 24);
            IntPtr selected = Selected(tree);
            return selected != IntPtr.Zero
                && memory.TryWrite(new NativeMethods.PointStruct { X = logical.X - own.X, Y = logical.Y - own.Y })
                && NativeMethods.SendMessage(tree, NativeMethods.TvmHitTest, IntPtr.Zero, memory.Address) == selected;
        });
    }

    public Rectangle VisibleBounds(IntPtr window) => geometry.GetVisibleBounds(window);

    public bool Reaches(IntPtr control, Point point)
    {
        IntPtr window = NativeMethods.WindowFromPoint(new NativeMethods.PointStruct { X = point.X, Y = point.Y });
        return control != IntPtr.Zero && (window == control || NativeMethods.IsChild(control, window));
    }

    public IReadOnlyList<TooltipWindow> Tooltips(int processId)
    {
        List<TooltipWindow> tooltips = [];
        foreach (IntPtr window in UiaControlAccess.TopLevelWindows(processId))
        {
            StringBuilder className = new(256);
            NativeMethods.GetClassName(window, className, className.Capacity);
            // A tooltip that closed between the list and this has no rectangle any more.
            if (Win32WindowGraph.IsTooltipClass(className.ToString())
                && NativeMethods.GetWindowRect(window, out NativeMethods.Rect rect)
                && rect.Right > rect.Left && rect.Bottom > rect.Top)
            {
                tooltips.Add(new TooltipWindow(window, Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom), Text(window), className.ToString()));
            }
        }

        return tooltips;
    }

    public Bitmap Picture(TooltipWindow tooltip) => Printed(geometry, tooltip.Handle);

    /// <summary>
    /// A tooltip or menu window as it paints itself, in its own pixels; outside the window region that shapes it, as a
    /// balloon's does, it is transparent.
    /// </summary>
    internal static Bitmap Printed(WindowGeometry geometry, IntPtr window) => geometry.InPixelsOf(window, () =>
    {
        Rectangle whole = geometry.GetWindowRectangle(window);
        using Bitmap printed = new(whole.Width, whole.Height, PixelFormat.Format32bppRgb);
        using (Graphics graphics = Graphics.FromImage(printed))
        {
            IntPtr hdc = graphics.GetHdc();
            bool done;
            try
            {
                done = NativeMethods.PrintWindow(window, hdc, NativeMethods.PwRenderFullContent);
            }
            finally
            {
                graphics.ReleaseHdc(hdc);
            }

            if (!done)
            {
                throw new InvalidOperationException($"PrintWindow failed for the window {window}.");
            }
        }

        Bitmap shaped = new(whole.Width, whole.Height, PixelFormat.Format32bppArgb);
        using Graphics target = Graphics.FromImage(shaped);
        using Region? region = WindowRegion(window);
        if (region is not null)
        {
            target.Clip = region;
        }

        target.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
        target.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
        target.DrawImage(printed, new Rectangle(Point.Empty, whole.Size), new Rectangle(Point.Empty, whole.Size), GraphicsUnit.Pixel);
        return shaped;
    });

    /// <summary>The window's region from its own corner, or null for a window that has none.</summary>
    private static Region? WindowRegion(IntPtr window)
    {
        IntPtr handle = NativeMethods.CreateRectRgn(0, 0, 0, 0);
        try
        {
            return NativeMethods.GetWindowRgn(window, handle) == NativeMethods.RegionError ? null : Region.FromHrgn(handle);
        }
        finally
        {
            NativeMethods.DeleteObject(handle);
        }
    }

    /// <summary>Asked of the window, as the window list holds no other process's text; else UI Automation's name.</summary>
    private static string Text(IntPtr window)
    {
        int length = (int)NativeMethods.SendMessage(window, NativeMethods.WmGetTextLength, IntPtr.Zero, IntPtr.Zero);
        if (length > 0)
        {
            StringBuilder text = new(length + 1);
            NativeMethods.SendMessage(window, NativeMethods.WmGetText, new IntPtr(text.Capacity), text);
            return text.ToString();
        }

        try
        {
            return KeepingPixels(() => AutomationElement.FromHandle(window).Current.Name);
        }
        catch (ElementNotAvailableException)
        {
            return string.Empty;
        }
    }
}
