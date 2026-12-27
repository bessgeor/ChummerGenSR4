using System.Drawing.Imaging;
using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>The hovered control through UI Automation, and the tooltip windows through the window list and <c>PrintWindow</c>.</summary>
internal sealed class Win32HoverWindows(ControlFinder finder, WindowGeometry geometry) : IHoverWindows
{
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
        NativeMethods.PointStruct client = default;
        if (!NativeMethods.ClientToScreen(tree, ref client))
        {
            throw new InvalidOperationException($"ClientToScreen failed for the tree window {tree}.");
        }

        double scale = geometry.GetWindowRectangle(tree).Width / (double)geometry.GetRenderedWindowRectangle(tree).Width;
        int itemHeight = (int)NativeMethods.SendMessage(tree, NativeMethods.TvmGetItemHeight, IntPtr.Zero, IntPtr.Zero);
        return TreeNodeArea.OnScreen(reported, new Point(client.X, client.Y), scale, itemHeight);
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

    /// <summary>
    /// In the tooltip's own pixels, as the window's picture is in the window's. A balloon is shaped by its window region,
    /// outside which the picture is transparent.
    /// </summary>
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

    /// <summary>
    /// Asked of the window itself, since the window list holds no text of another process's control; UI Automation's name
    /// when the window gives none.
    /// </summary>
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
