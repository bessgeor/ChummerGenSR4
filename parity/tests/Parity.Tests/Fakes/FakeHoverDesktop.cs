using Parity.Capture.Ui;

namespace Parity.Tests.Fakes;

/// <summary>
/// The pointer and the windows a hover reads, as plain objects: a tooltip is up while the pointer is on a control of the
/// hovered name and has not expired.
/// </summary>
internal sealed class FakeHoverDesktop : IHoverPointer, IHoverWindows
{
    public const int AppProcess = 7;
    public const string Text = "Attributes are the base of every test.";
    public static readonly IntPtr Window = 1;
    public static readonly IntPtr Control = 3;

    /// <summary>The controls of the hovered name.</summary>
    public List<HoverArea> Areas { get; } = [new(new Rectangle(20, 30, 40, 10), Control)];

    public Rectangle Bounds { get; set; } = new(0, 0, 200, 100);

    public Rectangle TooltipBounds { get; set; } = new(50, 50, 20, 10);

    /// <summary>The window the mouse finds at any point.</summary>
    public IntPtr WindowUnderPointer { get; set; } = Control;

    public bool HasTooltip { get; set; } = true;

    /// <summary>What the tooltip says.</summary>
    public string TooltipText { get; set; } = Text;

    /// <summary>Whether the tooltip is gone until the pointer leaves the control and comes back.</summary>
    public bool Expired { get; set; }

    public Point Position { get; set; }

    public List<Point> Moves { get; } = [];

    public void MoveTo(Point point)
    {
        Moves.Add(point);
        Position = point;
        if (!OnAControl(point))
        {
            Expired = false;
        }
    }

    public void EnsureAt(Point spot)
    {
        if (Position != spot)
        {
            throw new PointerException("scripted pointer move");
        }
    }

    public IReadOnlyList<HoverArea> FindHoverAreas(Func<IntPtr> window, string control) => Areas;

    public Rectangle VisibleBounds(IntPtr window) => Bounds;

    public bool Reaches(IntPtr control, Point point) => control == WindowUnderPointer;

    /// <summary>Whether a tree finds its selected node at any point.</summary>
    public bool SelectedNodeUnderPointer { get; set; } = true;

    public bool OnSelectedNode(IntPtr tree, Point point) => SelectedNodeUnderPointer;

    private bool OnAControl(Point point) => Areas.Any(area => area.Bounds.Contains(point));

    public IReadOnlyList<TooltipWindow> Tooltips(int processId) => HasTooltip && !Expired && OnAControl(Position)
        ? [new TooltipWindow(2, TooltipBounds, TooltipText, "tooltips_class32")]
        : [];

    /// <summary>Whether the tooltip goes away while it is pictured.</summary>
    public bool ExpiresWhenPictured { get; set; }

    public Bitmap Picture(TooltipWindow tooltip)
    {
        Expired |= ExpiresWhenPictured;
        Bitmap picture = new(tooltip.Bounds.Width, tooltip.Bounds.Height);
        using Graphics graphics = Graphics.FromImage(picture);
        graphics.Clear(Color.Red);
        return picture;
    }
}
