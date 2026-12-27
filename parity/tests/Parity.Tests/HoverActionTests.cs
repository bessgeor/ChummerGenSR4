using System.Drawing;
using Parity.Capture.Execution;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.ParityCases;
using Parity.Contracts.UiTree;
using Parity.Tests.Fakes;

namespace Parity.Tests;

public sealed class HoverActionTests
{
    private static readonly Point Spot = new(100, 2);
    private static readonly Point Middle = new(40, 35);

    private readonly FakeHoverDesktop _desktop = new();
    private readonly ManualTime _time = new();
    private readonly HoverActions _actions;
    private readonly ActionContext _context = new(
        () => FakeHoverDesktop.Window, () => FakeHoverDesktop.Window, new DialogSafeCaller(), () => { }, FakeHoverDesktop.AppProcess);

    public HoverActionTests() => _actions = new HoverActions(_desktop, _desktop, new StillPicture(_time), _time) { Sleep = _time.Advance };

    [Fact]
    public void A_hover_takes_the_control_and_no_other_field()
    {
        ParityAction action = Assert.Single(Expand(new CaseAction { Type = CaseActionType.Hover, Control = "lblAttributes" }));

        Assert.Equal(new HoverAction("lblAttributes"), action);
        Assert.Equal("hover:lblAttributes", action.Describe());
        Assert.Contains("'hover' requires 'control'", Assert.Throws<InvalidDataException>(() => Expand(new CaseAction { Type = CaseActionType.Hover })).Message);
        Assert.Contains(
            "'hover' does not take 'item'",
            Assert.Throws<InvalidDataException>(() => Expand(new CaseAction { Type = CaseActionType.Hover, Control = "treGear", Item = "Commlink" })).Message);
    }

    [Fact]
    public void A_side_performs_a_hover_and_records_it()
    {
        string directory = Directory.CreateTempSubdirectory("parity-hover-").FullName;
        try
        {
            ScriptedUiDriver driver = new();
            ParityCase parityCase = new(
                "build-test", "test.chum", "test.chum", Parity.Cases.CharacterMode.Build,
                [new CaptureAction("before"), new HoverAction("lblAttributes"), new CaptureAction("after")]);

            SideRun run = new SideExecutor(driver).Run(
                "canonical", "app.exe", parityCase, "character.chum", new UiTiming(TimeSpan.Zero, TimeSpan.Zero), null,
                name => Path.Combine(directory, $"{name}.png"));

            Assert.False(run.Failed);
            Assert.Equal(["capture", "hover:lblAttributes", "capture"], driver.Calls.Skip(1));
            Assert.False(parityCase.Acts);
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void The_pointer_rests_on_the_middle_of_the_control_it_reached_from_beside()
    {
        Hover hover = _actions.Start(_context, "lblAttributes", Spot);

        Assert.Equal(Middle, hover.Point);
        Assert.Equal(FakeHoverDesktop.Text, hover.Tooltip!.Text);
        Assert.Equal([Spot, new Point(Middle.X - 2, Middle.Y), new Point(Middle.X - 1, Middle.Y), Middle], _desktop.Moves);
    }

    [Fact]
    public void A_control_without_a_tooltip_fails_as_no_change_with_the_pointer_back()
    {
        _desktop.HasTooltip = false;
        SessionHover session = new(_actions);

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(_context, "lblPlain", Spot));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.StartsWith("No tooltip window showed", error.Message);
        Assert.Equal(Spot, _desktop.Position);
        Assert.Equal(Spot, _desktop.Moves[^1]);
        // It came to the control again before it gave up.
        Assert.True(_desktop.Moves.Count(move => move == Middle) > 1);
        Assert.Null(session.Resting);
    }

    [Fact]
    public void The_pointer_stays_away_long_enough_for_a_tooltip_to_let_go_before_each_time_it_comes()
    {
        _desktop.HasTooltip = false;
        int stays = 0;
        HoverActions actions = new(_desktop, _desktop, new StillPicture(_time), _time)
        {
            Sleep = pause =>
            {
                stays += _desktop.Position == Spot && pause >= HoverActions.Away ? 1 : 0;
                _time.Advance(pause);
            },
        };

        Assert.Throws<ActionFailedException>(() => actions.Start(_context, "treGear", Spot));

        Assert.True(stays > 1);
        Assert.Equal(_desktop.Moves.Count(move => move == Middle), stays);
    }

    [Fact]
    public void A_tooltip_window_whose_text_cannot_be_read_fails_as_no_change_and_says_so()
    {
        _desktop.TooltipText = string.Empty;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "treGear", Spot));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Contains("text could not be read", error.Message);
        Assert.Equal(Spot, _desktop.Position);
    }

    [Fact]
    public void A_tree_without_a_selected_node_fails_as_no_item()
    {
        _desktop.Areas.Clear();

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "treGear", Spot));

        Assert.Equal(ActionFailureKind.NoItem, error.Kind);
        Assert.Empty(_desktop.Moves);
    }

    [Theory]
    [InlineData("Commlink", "Commlink")]
    // A tooltip may drop an ampersand of the name.
    [InlineData("Smith & Wesson", "Smith  Wesson")]
    public void A_tooltip_that_only_repeats_the_selected_nodes_name_fails_as_no_change_with_the_pointer_back(string node, string text)
    {
        _desktop.Areas[0] = _desktop.Areas[0] with { Node = node };
        _desktop.TooltipText = text;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "treGear", Spot));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Equal(Spot, _desktop.Position);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void A_point_outside_the_window_or_over_another_window_is_refused_without_moving(bool outsideTheWindow)
    {
        if (outsideTheWindow)
        {
            _desktop.Bounds = new Rectangle(0, 0, 30, 30);
        }
        else
        {
            // What a scrolled out or covered control has at its middle, another app's window included.
            _desktop.WindowUnderPointer = FakeHoverDesktop.Control + 1;
        }

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "lblAttributes", Spot));

        Assert.Equal(ActionFailureKind.Other, error.Kind);
        Assert.Empty(_desktop.Moves);
    }

    [Fact]
    public void Of_several_controls_of_a_name_the_hover_takes_the_first_the_mouse_reaches()
    {
        IntPtr second = FakeHoverDesktop.Control + 1;
        _desktop.Areas.Add(new HoverArea(new Rectangle(20, 60, 40, 10), second));
        _desktop.WindowUnderPointer = second;

        Hover hover = _actions.Start(_context, "cmdImproveSkill", Spot);

        Assert.Equal((second, new Point(40, 65)), (hover.Target, hover.Point));
        Assert.DoesNotContain(Middle, _desktop.Moves);
    }

    // A node 60 wide and 16 high in the pixels of a tree 200 by 400 of them.
    [Theory]
    // Windows does not scale the tree, then shows two screen pixels or one and a quarter for one of its own.
    [InlineData(100, 200, 30, 0, 200, 400, 130, 200, 60, 16)]
    [InlineData(100, 200, 30, 0, 400, 800, 160, 200, 120, 32)]
    [InlineData(100, 200, 30, 0, 250, 500, 138, 200, 75, 20)]
    // The sixth row.
    [InlineData(100, 200, 30, 80, 200, 400, 130, 280, 60, 16)]
    [InlineData(100, 200, 30, 80, 400, 800, 160, 360, 120, 32)]
    [InlineData(100, 200, 30, 80, 250, 500, 138, 300, 75, 20)]
    // On a screen left of the first one.
    [InlineData(-1000, 200, 30, 80, 400, 800, -940, 360, 120, 32)]
    public void A_trees_node_is_where_the_screen_has_it_whichever_pixels_it_was_given_in(
        int clientX, int clientY, int x, int y, int width, int height, int screenX, int screenY, int screenWidth, int screenHeight)
    {
        Rectangle found = TreeNodeArea.OnScreen(new Rectangle(x, y, 60, 16), new Point(clientX, clientY), new Size(width, height), new Size(200, 400));

        Assert.Equal(new Rectangle(screenX, screenY, screenWidth, screenHeight), found);
    }

    [Theory]
    // No height, no width, and a window twice as wide on the screen but no higher.
    [InlineData(60, 0, 400, 800)]
    [InlineData(0, 16, 400, 800)]
    [InlineData(60, 16, 400, 400)]
    public void A_trees_node_is_not_placed_by_measures_that_contradict_each_other(int width, int height, int screenWidth, int screenHeight)
    {
        ActionFailedException error = Assert.Throws<ActionFailedException>(() => TreeNodeArea.OnScreen(
            new Rectangle(30, 0, width, height), new Point(100, 200), new Size(screenWidth, screenHeight), new Size(200, 400)));

        Assert.Equal(ActionFailureKind.Other, error.Kind);
        Assert.Contains("cannot be placed", error.Message);
    }

    [Fact]
    public void A_point_that_is_not_on_the_trees_selected_node_is_refused_without_moving()
    {
        _desktop.Areas[0] = _desktop.Areas[0] with { Node = "Commlink" };
        _desktop.SelectedNodeUnderPointer = false;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "treGear", Spot));

        Assert.Equal(ActionFailureKind.Other, error.Kind);
        Assert.Contains("selected node is not there", error.Message);
        Assert.Empty(_desktop.Moves);
    }

    [Fact]
    public void A_tooltip_is_not_raised_again_once_the_selected_node_has_left_the_point()
    {
        _desktop.Areas[0] = _desktop.Areas[0] with { Node = "Commlink" };
        SessionHover session = new(_actions);
        session.Start(_context, "treGear", Spot);
        _desktop.SelectedNodeUnderPointer = false;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Capture(Take));

        Assert.Contains("not raised again", error.Message);
        Assert.Equal(Spot, _desktop.Position);
    }

    [Fact]
    public void The_composed_picture_holds_the_window_and_the_tooltip_where_the_screen_has_them()
    {
        Size window = new(100, 80);
        Rectangle bounds = new(10, 10, 100, 80);
        Size tooltip = new(20, 10);

        Assert.Equal((window, new Point(0, 0), new Point(20, 30)), TooltipPicture.Place(window, bounds, tooltip, new Point(30, 40)));
        Assert.Equal((new Size(110, 80), new Point(0, 0), new Point(90, 30)), TooltipPicture.Place(window, bounds, tooltip, new Point(100, 40)));
        Assert.Equal((new Size(100, 90), new Point(0, 10), new Point(20, 0)), TooltipPicture.Place(window, bounds, tooltip, new Point(30, 0)));
        // A window Windows scales is pictured smaller than its bounds.
        Assert.Equal((window, new Point(0, 0), new Point(30, 20)), TooltipPicture.Place(window, new Rectangle(0, 0, 200, 160), tooltip, new Point(60, 40)));
    }

    [Fact]
    public void What_neither_picture_covers_has_the_fill_colour_and_a_transparent_tooltip_pixel_shows_what_is_under_it()
    {
        using Bitmap window = Filled(100, 80, Color.White);
        using Bitmap balloon = Filled(20, 10, Color.Red);
        balloon.SetPixel(0, 0, Color.Transparent);
        balloon.SetPixel(1, 9, Color.Transparent);

        using Bitmap composed = TooltipPicture.Compose(window, new Rectangle(0, 0, 100, 80), balloon, new Point(30, -5));

        Assert.Equal(new Size(100, 85), composed.Size);
        Assert.Equal(TooltipPicture.Fill.ToArgb(), composed.GetPixel(0, 0).ToArgb());
        Assert.Equal(TooltipPicture.Fill.ToArgb(), composed.GetPixel(30, 0).ToArgb());
        Assert.Equal(Color.Red.ToArgb(), composed.GetPixel(31, 0).ToArgb());
        Assert.Equal(Color.White.ToArgb(), composed.GetPixel(31, 9).ToArgb());
        Assert.Equal(Color.White.ToArgb(), composed.GetPixel(0, 5).ToArgb());
    }

    [Fact]
    public void Only_the_capture_right_after_a_hover_shows_the_tooltip_and_describes_it_last()
    {
        SessionHover session = new(_actions);
        IReadOnlyList<UiNode> tree = Tree();
        session.Start(_context, "lblAttributes", Spot);
        session.LeaveCaptured();
        Assert.Equal(Middle, session.Resting);

        using (Bitmap picture = session.Capture(Take))
        {
            Assert.Equal(Color.Red.ToArgb(), picture.GetPixel(55, 55).ToArgb());
        }

        IReadOnlyList<UiNode> described = session.Describe(tree);
        Assert.Equal(2, described.Count);
        UiNode tooltip = described[1];
        Assert.Equal(("ControlType.ToolTip", FakeHoverDesktop.Text, "tooltips_class32"), (tooltip.ControlType, tooltip.Name, tooltip.ClassName));
        Assert.Equal(0L, tooltip.Parent);
        Assert.Equal((50L, 50L, 20L, 10L), (tooltip.Bounds.X, tooltip.Bounds.Y, tooltip.Bounds.Width, tooltip.Bounds.Height));

        using Bitmap next = session.Capture(Take);

        Assert.Equal(Color.White.ToArgb(), next.GetPixel(55, 55).ToArgb());
        Assert.Single(session.Describe(tree));
        Assert.Null(session.Resting);
        Assert.Equal(Spot, _desktop.Position);
    }

    [Fact]
    public void A_capture_shows_and_describes_the_tooltip_though_it_has_gone_by_then()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "treGear", Spot);
        _desktop.Expired = true;

        using Bitmap picture = session.Capture(Take);

        Assert.Equal(Color.Red.ToArgb(), picture.GetPixel(55, 55).ToArgb());
        Assert.Equal(FakeHoverDesktop.Text, session.Describe(Tree())[^1].Name);
    }

    [Fact]
    public void A_tooltip_that_does_not_stay_up_for_its_picture_fails_as_no_change_with_the_pointer_back()
    {
        _desktop.ExpiresWhenPictured = true;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => _actions.Start(_context, "lblAttributes", Spot));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Equal(Spot, _desktop.Position);
    }

    [Fact]
    public void A_tooltip_that_timed_out_is_raised_once_more()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "lblAttributes", Spot);
        int moves = _desktop.Moves.Count;
        _desktop.Expired = true;

        using Bitmap picture = session.Capture(Take);

        Assert.Equal(Color.Red.ToArgb(), picture.GetPixel(55, 55).ToArgb());
        Assert.Equal(Spot, _desktop.Moves[moves]);
        Assert.Single(_desktop.Moves.Skip(moves), move => move == Middle);
        Assert.Equal(Middle, _desktop.Position);
        Assert.Equal(Middle, session.Resting);
        Assert.Equal(FakeHoverDesktop.Text, session.Describe(Tree())[^1].Name);
    }

    [Fact]
    public void A_tooltip_still_up_is_raised_anew_for_the_capture()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "lblAttributes", Spot);
        int moves = _desktop.Moves.Count;

        using Bitmap picture = session.Capture(Take);

        Assert.Equal(Spot, _desktop.Moves[moves]);
        Assert.Equal(Middle, _desktop.Moves[^1]);
    }

    [Fact]
    public void A_tooltip_that_does_not_come_back_fails_the_capture_as_no_change()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "lblAttributes", Spot);
        _desktop.HasTooltip = false;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Capture(Take));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.StartsWith("No tooltip window showed", error.Message);
        Assert.Equal(Spot, _desktop.Position);
        Assert.Null(session.Resting);
        Assert.Single(session.Describe(Tree()));
    }

    [Fact]
    public void A_tooltip_raised_again_that_only_repeats_the_nodes_name_fails_the_capture_as_no_change()
    {
        _desktop.Areas[0] = _desktop.Areas[0] with { Node = "Commlink" };
        SessionHover session = new(_actions);
        session.Start(_context, "treGear", Spot);
        _desktop.TooltipText = "Commlink";
        _desktop.Expired = true;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Capture(Take));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Contains("only repeats the name", error.Message);
        Assert.Equal(Spot, _desktop.Position);
        Assert.Null(session.Resting);
        Assert.Single(session.Describe(Tree()));
    }

    [Fact]
    public void A_tooltip_is_not_raised_again_once_another_window_lies_over_the_control()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "lblAttributes", Spot);
        int moves = _desktop.Moves.Count;
        _desktop.Expired = true;
        _desktop.WindowUnderPointer = FakeHoverDesktop.Control + 1;

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Capture(Take));

        Assert.Equal(ActionFailureKind.Other, error.Kind);
        Assert.Contains("not raised again", error.Message);
        // The one move is the pointer going back.
        Assert.Equal([Spot], _desktop.Moves.Skip(moves));
        Assert.Equal(Spot, _desktop.Position);
        Assert.Null(session.Resting);
    }

    [Fact]
    public void A_pointer_somebody_moved_fails_the_capture_instead_of_raising_the_tooltip_again()
    {
        SessionHover session = new(_actions);
        session.Start(_context, "lblAttributes", Spot);
        int moves = _desktop.Moves.Count;
        _desktop.Expired = true;
        _desktop.Position = new Point(5, 5);

        Assert.Throws<PointerException>(() => session.Capture(Take));
        Assert.Equal(moves, _desktop.Moves.Count);
        Assert.Equal(new Point(5, 5), _desktop.Position);
        Assert.Single(session.Describe(Tree()));
    }

    private WindowPicture Take() => new(Filled(200, 100, Color.White), _desktop.Bounds, FakeHoverDesktop.Window);

    private static Bitmap Filled(int width, int height, Color color)
    {
        Bitmap bitmap = new(width, height);
        using Graphics graphics = Graphics.FromImage(bitmap);
        graphics.Clear(color);
        return bitmap;
    }

    private static List<UiNode> Tree() =>
    [
        new UiNode
        {
            Parent = null,
            AutomationId = "frmCreate",
            Name = "Character",
            ControlType = "ControlType.Window",
            ClassName = "WindowsForms10.Window",
            Enabled = true,
            Bounds = new UiBounds { X = 0, Y = 0, Width = 200, Height = 100 },
        },
    ];

    private static IReadOnlyList<ParityAction> Expand(CaseAction action) =>
        new ActionExpander().Expand([action], new Dictionary<string, List<CaseAction>>(), "actions");

    private sealed class ManualTime : TimeProvider
    {
        private long _ticks;

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override long GetTimestamp() => _ticks;

        public void Advance(TimeSpan time) => _ticks += time.Ticks;
    }
}
