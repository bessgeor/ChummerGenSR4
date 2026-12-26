using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Ui;
using Parity.Contracts.UiTree;
using Parity.Imaging;

namespace Parity.Hosted.Tests;

/// <summary>
/// A hover as the capture runner performs it, on real tooltips: the tooltip is in the capture and in its tree, and the
/// pointer goes back. These tests show a window and move the pointer, so they need the interactive desktop to themselves.
/// </summary>
public sealed class HoverTooltipTests
{
    private static readonly WindowGeometry Geometry = new();

    [Theory]
    [InlineData("lblTipped", "The attributes of the character.")]
    [InlineData("treGear", "A commlink.")]
    // The first of this name is scrolled out of its panel over a label with a tooltip of its own.
    [InlineData("lblRow", "The row on screen.")]
    public void A_hover_shows_the_tooltip_in_the_capture_and_the_tree_the_same_in_two_runs(string control, string text)
    {
        (ArgbImage plain, ArgbImage first, UiNode described) = Run(control);
        (_, ArgbImage second, _) = Run(control);

        Assert.False(Same(plain, first));
        Assert.True(Same(first, second));
        Assert.Equal("ControlType.ToolTip", described.ControlType);
        Assert.Equal(text, described.Name);
    }

    [Fact]
    public void A_capture_taken_after_the_tree_has_taken_its_tooltip_down_shows_it_all_the_same()
    {
        (_, ArgbImage soon, _) = Run("treGear");
        // Windows takes a tree's tooltip down after ten double-click times, which are 5 s by default.
        (_, ArgbImage late, UiNode described) = Run("treGear", TimeSpan.FromSeconds(7));

        Assert.True(Same(soon, late));
        Assert.Equal("A commlink.", described.Name);
    }

    [Theory]
    [InlineData("lblPlain", nameof(ActionFailureKind.NoChange), "No tooltip window showed")]
    // UI Automation reports it on screen, but where it would be lies a label with a tooltip, which must not pass for its own.
    [InlineData("lblGone", nameof(ActionFailureKind.Other), "does not reach")]
    public void A_control_without_a_tooltip_or_scrolled_out_of_its_panel_fails_with_the_pointer_back(
        string control, string kind, string message)
    {
        using FormHost host = new(Build);
        host.Activate();
        PointerParker pointer = new();
        Point spot = pointer.Park(Geometry.GetVisibleBounds(host.Handle));
        SessionHover session = new(Actions(pointer));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(host.Context, control, spot));

        Assert.Equal(kind, error.Kind.ToString());
        Assert.Contains(message, error.Message);
        Assert.Equal(spot, Cursor.Position);
        Assert.Null(session.Resting);
    }

    /// <summary>
    /// The selected node of the narrow tree has no tooltip text, and a name the tree cuts off and shows as a tooltip. The
    /// failure must be that of this tooltip, not that none showed, which a tree that never shows one would give too.
    /// </summary>
    [Fact]
    public void A_tree_that_only_shows_the_cut_off_name_of_its_selected_node_fails_as_no_change()
    {
        ActionFailedException error = Refused("treNarrow");

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Contains("only repeats the name", error.Message);
    }

    /// <summary>The failure of a hover on the control, after which the pointer is where it was parked.</summary>
    private static ActionFailedException Refused(string control)
    {
        using FormHost host = new(Build);
        host.Activate();
        PointerParker pointer = new();
        Point spot = pointer.Park(Geometry.GetVisibleBounds(host.Handle));
        SessionHover session = new(Actions(pointer));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(host.Context, control, spot));

        pointer.EnsureAt(spot);
        return error;
    }

    private static (ArgbImage Plain, ArgbImage Hovered, UiNode Tooltip) Run(string control, TimeSpan untilCapture = default)
    {
        using FormHost host = new(Build);
        host.Activate();
        new KeyboardCues().Hide(host.Handle);
        PointerParker pointer = new();
        Point spot = pointer.Park(Geometry.GetVisibleBounds(host.Handle));
        SessionHover session = new(Actions(pointer));
        WindowCapturer capturer = new(Geometry);
        WindowPicture Take()
        {
            Rectangle bounds = Geometry.GetVisibleBounds(host.Handle);
            return new WindowPicture(capturer.Capture(host.Handle, bounds), bounds, host.Handle);
        }

        using Bitmap plain = Take().Picture;
        session.Start(host.Context, control, spot);
        Thread.Sleep(untilCapture);
        using Bitmap hovered = session.Capture(Take);
        IReadOnlyList<UiNode> tree = session.Describe(new UiTreeReader().Read(host.Handle));
        session.LeaveCaptured();
        pointer.EnsureAt(spot);
        return (ArgbImage.FromBitmap(plain), ArgbImage.FromBitmap(hovered), tree[^1]);
    }

    private static HoverActions Actions(PointerParker pointer) =>
        new(pointer, new Win32HoverWindows(new ControlFinder(), Geometry), new StillPicture(TimeProvider.System), TimeProvider.System);

    private static bool Same(ArgbImage left, ArgbImage right) => left.Size == right.Size && left.Pixels.SequenceEqual(right.Pixels);

    /// <summary>
    /// A label with a balloon tooltip, a tree whose selected node has one, a label with none, a narrow tree whose selected
    /// node has none, and a panel scrolled so that its first labels lie over a label above it that has a tooltip too.
    /// </summary>
    private static void Build(Form form)
    {
        ToolTip tips = new() { IsBalloon = true, InitialDelay = 250, AutoPopDelay = 10000 };
        form.Disposed += (_, _) => tips.Dispose();
        Label tipped = new() { Name = "lblTipped", Text = "Attributes", AutoSize = true, Location = new Point(40, 100) };
        tips.SetToolTip(tipped, "The attributes of the character.");
        TreeView tree = new() { Name = "treGear", Location = new Point(40, 180), Size = new Size(220, 120), ShowNodeToolTips = true, HideSelection = false };
        TreeNode commlink = tree.Nodes.Add("Commlink");
        commlink.ToolTipText = "A commlink.";
        tree.SelectedNode = commlink;
        form.Controls.Add(tipped);
        form.Controls.Add(tree);
        form.Controls.Add(new Label { Name = "lblPlain", Text = "Plain", AutoSize = true, Location = new Point(40, 340) });
        // A WinForms tree shows the name of a node without tooltip text only when the node's right edge, in the tree's own
        // coordinates, lies past the tree's, in its parent's: so the tree sits at the corner of a panel of its own, where
        // both count from the same place. It is wide enough that the middle of the node is still on it.
        TreeView narrow = new() { Name = "treNarrow", Size = new Size(120, 80), ShowNodeToolTips = true, HideSelection = false };
        narrow.SelectedNode = narrow.Nodes.Add("A commlink with a long name");
        Panel holder = new() { Name = "panNarrow", Location = new Point(320, 260), Size = narrow.Size };
        holder.Controls.Add(narrow);
        form.Controls.Add(holder);

        Label behind = new() { Name = "lblBehind", Text = "Behind", Location = new Point(320, 90), Size = new Size(240, 30) };
        tips.SetToolTip(behind, "Behind the panel.");
        Panel panel = new() { Name = "panRows", Location = new Point(320, 140), Size = new Size(240, 100), AutoScroll = true };
        Label Row(string name, int x, int y)
        {
            Label row = new() { Name = name, Text = name, Location = new Point(x, y), Size = new Size(90, 20) };
            panel.Controls.Add(row);
            return row;
        }

        Row("lblGone", 0, 0);
        tips.SetToolTip(Row("lblRow", 110, 0), "The row scrolled out.");
        tips.SetToolTip(Row("lblRow", 110, 60), "The row on screen.");
        Row("lblEnd", 0, 300);
        form.Controls.Add(behind);
        form.Controls.Add(panel);
        // Added before the host waits for the form to be shown, so the panel is scrolled by then.
        form.Shown += (_, _) => panel.AutoScrollPosition = new Point(0, 40);
    }
}
