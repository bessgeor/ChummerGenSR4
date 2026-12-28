using System.Drawing;
using Parity.Capture.Execution;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.ParityCases;
using Parity.Contracts.UiTree;
using Parity.Tests.Fakes;

namespace Parity.Tests;

public sealed class MenuCaptureTests
{
    private const IntPtr Window = 1;

    private readonly FakeControlAccess _access = new();
    private int _settled;

    [Fact]
    public void A_context_menu_without_an_item_is_shown_and_one_with_an_item_is_invoked()
    {
        ParityAction shown = Assert.Single(Expand(new CaseAction { Type = CaseActionType.ContextMenu, Control = "treQualities" }));
        ParityAction invoked = Assert.Single(Expand(new CaseAction { Type = CaseActionType.ContextMenu, Control = "treGear", Item = "Add as Plugin" }));

        Assert.Equal(new ShowContextMenuAction("treQualities"), shown);
        Assert.Equal("contextMenu:treQualities", shown.Describe());
        Assert.Equal(new ContextMenuAction("treGear", "Add as Plugin"), invoked);
        Assert.Equal("contextMenu:treGear=Add as Plugin", invoked.Describe());
        Assert.Contains(
            "'contextMenu' requires 'control'",
            Assert.Throws<InvalidDataException>(() => Expand(new CaseAction { Type = CaseActionType.ContextMenu })).Message);
        Assert.Contains(
            "'contextMenu' does not take 'value'",
            Assert.Throws<InvalidDataException>(() => Expand(new CaseAction { Type = CaseActionType.ContextMenu, Control = "a", Value = "b" })).Message);
    }

    [Fact]
    public void A_side_shows_a_menu_and_records_it()
    {
        string directory = Directory.CreateTempSubdirectory("parity-menu-").FullName;
        try
        {
            ScriptedUiDriver driver = new();
            ParityCase parityCase = new(
                "build-test", "test.chum", "test.chum", Parity.Cases.CharacterMode.Build,
                [new CaptureAction("before"), new ShowContextMenuAction("treQualities"), new CaptureAction("menu")]);
            // Showing a menu runs the app's focus and Opening handlers, so each side gets its own character.
            Assert.True(parityCase.Acts);

            SideRun run = new SideExecutor(driver).Run(
                "canonical", "app.exe", parityCase, "character.chum", new UiTiming(TimeSpan.Zero, TimeSpan.Zero), null,
                name => Path.Combine(directory, $"{name}.png"));

            Assert.False(run.Failed);
            Assert.Equal(["capture", "contextMenu:treQualities", "capture"], driver.Calls.Skip(1));
            Assert.Equal("contextMenu:treQualities", run.Actions[1].Action);
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void A_shown_menu_is_read_and_closed_with_nothing_invoked()
    {
        int invoked = 0;
        using Bitmap picture = new(2, 2);
        ShownMenu shown = Menu(picture);
        FakeMenu menu = new(new MenuEntry("Notes", () => invoked++)) { Shown = shown };
        _access.Menus["treQualities"] = menu;

        ShownMenu read = new ControlActions(_access).ShowMenu(Context(), "treQualities");

        Assert.Same(shown, read);
        Assert.True(menu.Closed);
        Assert.Equal(0, invoked);
        Assert.Equal(1, _settled);
    }

    [Fact]
    public void A_menu_that_cannot_be_pictured_is_closed_and_fails()
    {
        FakeMenu menu = new();
        _access.Menus["treQualities"] = menu;

        Assert.Throws<InvalidOperationException>(() => new ControlActions(_access).ShowMenu(Context(), "treQualities"));

        Assert.True(menu.Closed);
    }

    [Fact]
    public void A_shown_menu_that_stays_on_screen_fails_the_action()
    {
        using Bitmap picture = new(2, 2);
        _access.Menus["treQualities"] = new FakeMenu { Shown = Menu(picture), StaysOpen = true };

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => new ControlActions(_access).ShowMenu(Context(), "treQualities"));

        Assert.Equal(ActionFailureKind.Other, error.Kind);
        Assert.Contains("still on screen", error.Message);
        Assert.Throws<ArgumentException>(() => picture.Width);
    }

    [Fact]
    public void A_menu_that_does_not_open_fails_as_no_menu()
    {
        _access.WithoutMenu = "lblName";

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => new ControlActions(_access).ShowMenu(Context(), "lblName"));

        Assert.Equal(ActionFailureKind.NoMenu, error.Kind);
        Assert.Equal(0, _settled);
    }

    [Fact]
    public void The_next_capture_shows_the_menu_where_it_stood_and_its_tree_describes_it_once()
    {
        SessionMenu session = new();
        session.Hold("treQualities", Menu(Filled(new Size(4, 3), Color.Red)), Window);
        Assert.True(session.Pending);
        Assert.Equal(Tree(), session.Describe(Tree()));

        using Bitmap captured = session.Capture(() => Taken(Window));
        IReadOnlyList<UiNode> tree = session.Describe(Tree());

        Assert.Equal(new Size(20, 10), captured.Size);
        Assert.Equal(Color.White.ToArgb(), captured.GetPixel(0, 0).ToArgb());
        Assert.Equal(Color.Red.ToArgb(), captured.GetPixel(5, 2).ToArgb());
        Assert.Equal(Color.Red.ToArgb(), captured.GetPixel(8, 4).ToArgb());
        Assert.Equal(Color.White.ToArgb(), captured.GetPixel(9, 5).ToArgb());
        Assert.False(session.Pending);

        Assert.Equal(3, tree.Count);
        Assert.Equal(("ControlType.Menu", "cmsQuality", "WindowsForms10.Window.20808.app.0.1"), (tree[1].ControlType, tree[1].AutomationId, tree[1].ClassName));
        Assert.Equal((0L, 105L, 52L, 4L, 3L), ((long)tree[1].Parent!, (long)tree[1].Bounds.X, (long)tree[1].Bounds.Y, (long)tree[1].Bounds.Width, (long)tree[1].Bounds.Height));
        Assert.Equal(("ControlType.MenuItem", "Notes", false), (tree[2].ControlType, tree[2].Name, tree[2].Enabled));
        Assert.Equal(1L, (long)tree[2].Parent!);

        session.LeaveCaptured();
        Assert.Single(session.Describe(Tree()));
        using Bitmap plain = session.Capture(() => Taken(Window));
        Assert.Equal(Color.White.ToArgb(), plain.GetPixel(5, 2).ToArgb());
    }

    [Fact]
    public void A_pending_menu_is_forgotten_when_it_is_dropped_and_stays_when_only_a_captured_one_is_left()
    {
        SessionMenu session = new();
        session.Hold("treQualities", Menu(Filled(new Size(4, 3), Color.Red)), Window);
        session.LeaveCaptured();
        Assert.True(session.Pending);

        session.Drop();

        Assert.False(session.Pending);
        using Bitmap plain = session.Capture(() => Taken(Window));
        Assert.Equal(Color.White.ToArgb(), plain.GetPixel(5, 2).ToArgb());
        Assert.Single(session.Describe(Tree()));
    }

    [Fact]
    public void Another_window_that_became_active_fails_the_capture_of_a_menu()
    {
        SessionMenu session = new();
        session.Hold("treQualities", Menu(Filled(new Size(4, 3), Color.Red)), Window);

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Capture(() => Taken(2)));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.Contains("'treQualities'", error.Message);
        Assert.False(session.Pending);
    }

    private ActionContext Context() => new(() => Window, () => Window, new DialogSafeCaller(), () => _settled++, 1);

    private static IReadOnlyList<ParityAction> Expand(CaseAction action) =>
        new ActionExpander().Expand([action], new Dictionary<string, List<CaseAction>>(), "actions");

    /// <summary>A menu 5 right of and 2 below the corner of the window <see cref="Taken"/> pictures.</summary>
    private static ShownMenu Menu(Bitmap picture) => new(
        "cmsQuality", "WindowsForms10.Window.20808.app.0.1", new Rectangle(105, 52, picture.Width, picture.Height),
        [new ShownMenuItem("Notes", false, new Rectangle(106, 53, 2, 1))], picture);

    private static WindowPicture Taken(IntPtr window) => new(Filled(new Size(20, 10), Color.White), new Rectangle(100, 50, 20, 10), window);

    private static Bitmap Filled(Size size, Color color)
    {
        Bitmap bitmap = new(size.Width, size.Height);
        using Graphics graphics = Graphics.FromImage(bitmap);
        graphics.Clear(color);
        return bitmap;
    }

    private static List<UiNode> Tree() => [Root];

    private static readonly UiNode Root = new()
    {
        Parent = null,
        AutomationId = "frmCareer",
        Name = "Career",
        ControlType = "ControlType.Window",
        ClassName = "WindowsForms10.Window.8.app.0.1",
        Enabled = true,
        Bounds = new UiBounds { X = 100, Y = 50, Width = 20, Height = 10 },
    };
}
