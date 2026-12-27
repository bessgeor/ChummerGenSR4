using System.Drawing.Imaging;
using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>The hovered control through UI Automation, and the tooltip windows through the window list and <c>PrintWindow</c>.</summary>
internal sealed class Win32HoverWindows(ControlFinder finder, WindowGeometry geometry) : IHoverWindows
{
    private static readonly IntPtr PerMonitorAware = new(-3);

    public IReadOnlyList<HoverArea> FindHoverAreas(Func<IntPtr> window, string control) =>
        [.. finder.FindEach(window, control).Select(AreaOf).OfType<HoverArea>()];

    private HoverArea? AreaOf(AutomationElement element)
    {
        // A tree's node has no window of its own: the mouse reaches it through the tree's.
        IntPtr handle = element.Current.NativeWindowHandle;
        string? name = null;
        if (element.Current.ControlType == ControlType.Tree)
        {
            AutomationElement? node = element.FindFirst(
                TreeScope.Descendants,
                new AndCondition(
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TreeItem),
                    new PropertyCondition(SelectionItemPattern.IsSelectedProperty, true)));
            if (node is null || node.Current.IsOffscreen)
            {
                return null;
            }

            element = node;
            name = node.Current.Name;
        }

        System.Windows.Rect area = element.Current.BoundingRectangle;
        if (area.IsEmpty)
        {
            return null;
        }

        Rectangle bounds = new((int)Math.Round(area.X), (int)Math.Round(area.Y), (int)Math.Round(area.Width), (int)Math.Round(area.Height));
        return new HoverArea(name is null ? bounds : NodeOnScreen(handle, bounds), handle, name);
    }

    private Rectangle NodeOnScreen(IntPtr tree, Rectangle reported)
    {
        // The screen's pixels, then the tree's, whatever the thread is set to once UI Automation has answered.
        IntPtr before = NativeMethods.SetThreadDpiAwarenessContext(PerMonitorAware);
        try
        {
            Point client = Corner(tree);
            int width = geometry.GetWindowRectangle(tree).Width;
            return geometry.InPixelsOf(tree, () => TreeNodeArea.OnScreen(
                reported, client, Corner(tree), width / (double)geometry.GetWindowRectangle(tree).Width,
                (int)NativeMethods.SendMessage(tree, NativeMethods.TvmGetItemHeight, IntPtr.Zero, IntPtr.Zero), RowOfSelected(tree)));
        }
        finally
        {
            NativeMethods.SetThreadDpiAwarenessContext(before);
        }
    }

    private static Point Corner(IntPtr window)
    {
        NativeMethods.PointStruct corner = default;
        return NativeMethods.ClientToScreen(window, ref corner)
            ? new Point(corner.X, corner.Y)
            : throw new InvalidOperationException($"ClientToScreen failed for the tree window {window}.");
    }

    /// <summary>The rows the tree shows above its selected node, asked without a pointer into the app's memory.</summary>
    private static int RowOfSelected(IntPtr tree)
    {
        IntPtr Item(int which, IntPtr from) => NativeMethods.SendMessage(tree, NativeMethods.TvmGetNextItem, which, from);
        IntPtr selected = Item(NativeMethods.TvgnCaret, IntPtr.Zero);
        IntPtr shown = Item(NativeMethods.TvgnFirstVisible, IntPtr.Zero);
        for (int row = 0; shown != IntPtr.Zero; row++, shown = Item(NativeMethods.TvgnNextVisible, shown))
        {
            if (shown == selected)
            {
                return row;
            }
        }

        StringBuilder name = new(256);
        NativeMethods.GetClassName(tree, name, name.Capacity);
        throw new ActionFailedException(ActionFailureKind.Other, $"The window {tree} of class {name} shows no selected node.");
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

    /// <summary>In the tooltip's own pixels; outside the window region that shapes a balloon it is transparent.</summary>
    public Bitmap Picture(TooltipWindow tooltip) => geometry.InPixelsOf(tooltip.Handle, () =>
    {
        Rectangle whole = geometry.GetWindowRectangle(tooltip.Handle);
        using Bitmap printed = new(whole.Width, whole.Height, PixelFormat.Format32bppRgb);
        using (Graphics graphics = Graphics.FromImage(printed))
        {
            IntPtr hdc = graphics.GetHdc();
            bool done;
            try
            {
                done = NativeMethods.PrintWindow(tooltip.Handle, hdc, NativeMethods.PwRenderFullContent);
            }
            finally
            {
                graphics.ReleaseHdc(hdc);
            }

            if (!done)
            {
                throw new InvalidOperationException($"PrintWindow failed for the tooltip window {tooltip.Handle}.");
            }
        }

        Bitmap shaped = new(whole.Width, whole.Height, PixelFormat.Format32bppArgb);
        using Graphics target = Graphics.FromImage(shaped);
        using Region? region = WindowRegion(tooltip.Handle);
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
            return AutomationElement.FromHandle(window).Current.Name;
        }
        catch (ElementNotAvailableException)
        {
            return string.Empty;
        }
    }
}
