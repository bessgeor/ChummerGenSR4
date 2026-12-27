using System.Collections.Concurrent;
using System.ComponentModel;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;
using Parity.Contracts.UiTree;
using Parity.Imaging;

namespace Parity.Hosted.Tests;

/// <summary>A hover as the capture runner performs it, on real tooltips: the tooltip is in the capture and in its tree, and the
/// pointer goes back. These tests show a window and move the pointer, so they need the desktop to themselves.</summary>
public sealed class HoverTooltipTests
{
    private static readonly WindowGeometry Geometry = new();
    private static readonly ConcurrentQueue<string> Seen = new();
    private static string? _worked;

    [Theory]
    [InlineData("lblTipped", "The attributes of the character.")]
    [InlineData("treGear", "A commlink.")]
    // The first of this name is scrolled out of its panel over a label with a tooltip of its own.
    [InlineData("lblRow", "The row on screen.")]
    public void A_hover_shows_the_tooltip_in_the_capture_and_the_tree_the_same_in_two_runs(string control, string text)
    {
        Shot first = Run(control);

        Assert.False(Same(first.Plain, first.Hovered));
        Assert.Equal("ControlType.ToolTip", first.Tooltip.ControlType);
        Assert.Contains("tooltips_class32", first.Tooltip.ClassName);
        Assert.Equal(text, first.Tooltip.Name);
        // Four runs, not the two of the name: pictures have differed in some runs and not in others.
        for (int run = 2; run <= 4; run++)
        {
            Shot next = Run(control);
            Assert.True(Same(first.Hovered, next.Hovered), $"The picture of run {run} differs from the first. {Apart(first, next)}");
        }
    }

    [Fact]
    public void A_capture_taken_after_the_tree_has_taken_its_tooltip_down_shows_it_all_the_same()
    {
        Shot soon = Run("treGear");
        // Windows takes a tree's tooltip down after ten double-click times, which are 5 s by default.
        Shot late = Run("treGear", TimeSpan.FromSeconds(7));

        Assert.False(Same(late.Plain, late.Hovered));
        Assert.True(Same(soon.Hovered, late.Hovered), $"The picture taken 7 s after the hover differs. {Apart(soon, late)}");
        Assert.Equal("A commlink.", late.Tooltip.Name);
    }

    [Theory]
    [InlineData("lblPlain", nameof(ActionFailureKind.NoChange), "No tooltip window showed")]
    // UI Automation reports it on screen, but where it would be lies a label with a tooltip, which must not pass for its own.
    [InlineData("lblGone", nameof(ActionFailureKind.Other), "does not reach")]
    public void A_control_without_a_tooltip_or_scrolled_out_of_its_panel_fails_with_the_pointer_back(
        string control, string kind, string message)
    {
        using AwareThread aware = new();
        using FormHost host = Host(control);
        PointerParker pointer = new();
        Point spot = Ready(host, pointer);
        SessionHover session = new(Actions(pointer));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(host.Context, control, spot));

        Assert.Equal(kind, error.Kind.ToString());
        Assert.Contains(message, error.Message);
        Assert.True(NativeMethods.GetCursorPos(out NativeMethods.PointStruct rests));
        Assert.Equal(spot, new Point(rests.X, rests.Y));
        Assert.Null(session.Resting);
    }

    /// <summary>
    /// The narrow tree's selected node has no tooltip text, and a name the tree cuts off and shows as a tooltip. The
    /// failure must be that of this tooltip, not that none showed, which a tree that never shows one would give too.
    /// </summary>
    [Fact]
    public void A_tree_that_only_shows_the_cut_off_name_of_its_selected_node_fails_as_no_change()
    {
        using AwareThread aware = new();
        using FormHost host = Host("treNarrow");
        PointerParker pointer = new();
        Point spot = Ready(host, pointer);
        SessionHover session = new(Actions(pointer));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(host.Context, "treNarrow", spot));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        bool cutOff = error.Message.Contains("only repeats the name", StringComparison.Ordinal);
        Assert.True(cutOff, $"{error.Message} This hover, {Log()}");
        Assert.True(NativeMethods.GetCursorPos(out NativeMethods.PointStruct rests));
        Assert.Equal(spot, new Point(rests.X, rests.Y));
        Assert.Null(session.Resting);
    }

    /// <summary>A tree Windows scales, as the app's are. Without a hover: one of .NET 10 misses its own node there (see <c>Host</c>).</summary>
    [Fact]
    public void The_selected_node_of_a_tree_Windows_scales_is_found_where_the_screen_has_it()
    {
        using AwareThread aware = new();
        using FormHost host = new(Build, scaled: true);
        Settled(host.Handle);
        IntPtr tree = host.Read<TreeView, IntPtr>("treGear", view => view.Handle);
        // In the tree's own pixels, from the corner of its client area.
        Rectangle node = host.Read<TreeView, Rectangle>("treGear", view => view.SelectedNode!.Bounds);
        double scale = Geometry.GetWindowRectangle(tree).Width / (double)Geometry.GetRenderedWindowRectangle(tree).Width;
        NativeMethods.PointStruct client = default;
        Assert.True(NativeMethods.ClientToScreen(tree, ref client));

        HoverArea area = Assert.Single(new Win32HoverWindows(new ControlFinder(), Geometry).FindHoverAreas(() => host.Handle, "treGear"));
        Rectangle found = area.Bounds;

        // Top and height tell: the middle of a rectangle in the wrong pixels can still lie on a node at the top.
        string where = $"The node is at {node} in its tree at {client.X}, {client.Y}, {scale:0.##} screen pixels to one, and was found at {found}. "
            + $"{Asked(area, tree)}";
        Assert.True(Math.Abs(found.Y - client.Y - node.Y * scale) <= scale && Math.Abs(found.Height - node.Height * scale) <= scale, where);
    }

    /// <summary>What tells a wrong window, or a thread UI Automation left in other pixels, from a wrong conversion.</summary>
    private static string Asked(HoverArea area, IntPtr tree) =>
        $"Its window is {(area.Control == tree ? "the tree" : "another")}, node '{area.Node}', the thread's awareness after "
        + $"{GetAwarenessFromDpiAwarenessContext(GetThreadDpiAwarenessContext())}.";

    [DllImport("user32.dll")] private static extern IntPtr GetThreadDpiAwarenessContext();
    [DllImport("user32.dll")] private static extern int GetAwarenessFromDpiAwarenessContext(IntPtr context);

    private static Shot Run(string control, TimeSpan untilCapture = default)
    {
        using AwareThread aware = new();
        using FormHost host = Host(control);
        PointerParker pointer = new();
        Point spot = Ready(host, pointer);
        SessionHover session = new(Actions(pointer));
        WindowCapturer capturer = new(Geometry);
        // As the capture runner takes its picture: of settled bounds, once the window has painted.
        WindowPicture Take()
        {
            Rectangle bounds = Settled(host.Handle);
            new StillPicture(TimeProvider.System).Wait(() => capturer.Capture(host.Handle, bounds), Thread.Sleep);
            return new WindowPicture(capturer.Capture(host.Handle, bounds), bounds, host.Handle);
        }

        using Bitmap plain = Take().Picture;
        Explained(() => { session.Start(host.Context, control, spot); return session.Resting; });
        Thread.Sleep(untilCapture);
        using Bitmap hovered = Explained(() => session.Capture(Take));
        IReadOnlyList<UiNode> tree = session.Describe(new UiTreeReader().Read(host.Handle));
        session.LeaveCaptured();
        Assert.True(NativeMethods.GetCursorPos(out NativeMethods.PointStruct rests));
        Assert.Equal(spot, new Point(rests.X, rests.Y));
        return new Shot(ArgbImage.FromBitmap(plain), ArgbImage.FromBitmap(hovered), tree[0], tree[^1]);
    }

    /// <summary>What tells a tooltip that moved or changed between two hovers from a window that did.</summary>
    private static string Apart(Shot one, Shot other)
    {
        ArgbImage left = one.Hovered, right = other.Hovered;
        Point[] differing =
        [
            .. from y in Enumerable.Range(0, Math.Min(left.Size.Height, right.Size.Height))
               from x in Enumerable.Range(0, Math.Min(left.Size.Width, right.Size.Width))
               where left[x, y] != right[x, y]
               select new Point(x, y),
        ];
        string within = differing.Length == 0
            ? "none"
            : $"{differing.Length} from {differing.Min(at => at.X)},{differing.Min(at => at.Y)} to {differing.Max(at => at.X)},{differing.Max(at => at.Y)}";
        return $"Pictures {left.Size} and {right.Size}, differing pixels {within}. On the screen, the window at {one.Window.Bounds.X},"
            + $"{one.Window.Bounds.Y} and {other.Window.Bounds.X},{other.Window.Bounds.Y}; the tooltip at {Area(one.Tooltip)} and "
            + $"{Area(other.Tooltip)}. The pictures from before the hovers are {(Same(one.Plain, other.Plain) ? "equal" : "different")}.";
    }

    private static Rectangle Area(UiNode node) =>
        new((int)node.Bounds.X, (int)node.Bounds.Y, (int)node.Bounds.Width, (int)node.Bounds.Height);

    /// <summary>What a hover gives. Its failure reports what this hover saw and what one that worked saw.</summary>
    private static T Explained<T>(Func<T> hover)
    {
        Seen.Clear();
        try
        {
            T result = hover();
            _worked = Seen.Any(one => one.StartsWith("tree 200", StringComparison.Ordinal)) ? Log() : _worked;
            return result;
        }
        catch (ActionFailedException error)
        {
            // This hover comes last, as only the end of a report may be read.
            throw new Xunit.Sdk.XunitException($"{error.Message}\nA hover that worked, {_worked ?? "none before it."}\nThis hover, {Log()}");
        }
    }

    private static string Log() => $"seen (messages in hex): {string.Join("; ", Seen.TakeLast(150))}.";

    private static void Note(string what)
    {
        if (Seen.LastOrDefault() != what)
        {
            Seen.Enqueue(what);
        }
    }

    private static string Who(IntPtr window) =>
        window == IntPtr.Zero ? "none" : Control.FromHandle(window)?.Name is { Length: > 0 } name ? name : $"{window:X}";

    /// <summary>How the form's thread, which asks, the one in the foreground and the mouse stand.</summary>
    private static string Standing()
    {
        NativeMethods.GuiThreadInfo form = new() { Size = Marshal.SizeOf<NativeMethods.GuiThreadInfo>() };
        NativeMethods.GuiThreadInfo front = form;
        NativeMethods.GetGUIThreadInfo(NativeMethods.GetCurrentThreadId(), ref form);
        NativeMethods.GetGUIThreadInfo(0, ref front);
        // CURSORINFO: its size, then the flags, which are 1 while the cursor shows and 2 while touch input hides it.
        int[] cursor = [24, 0, 0, 0, 0, 0];
        GetCursorInfo(cursor);
        return $"active {Who(form.Active)}, focus {Who(form.Focus)}, capture {Who(form.Capture)}, flags {form.Flags:X}, "
            + $"foreground {Who(NativeMethods.GetForegroundWindow())} with capture {Who(front.Capture)}, "
            + $"cursor {cursor[1]}, buttons held {GetAsyncKeyState(1) < 0}/{GetAsyncKeyState(2) < 0}";
    }

    [DllImport("user32.dll")] private static extern bool GetCursorInfo([In, Out] int[] info);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);

    /// <summary>Brings the form to the front and the pointer to its title bar, as the runner does.</summary>
    private static Point Ready(FormHost host, PointerParker pointer)
    {
        host.Activate();
        new KeyboardCues().Hide(host.Handle);
        Point spot = pointer.Park(Settled(host.Handle));
        // What is seen from here on belongs to the hover.
        Seen.Clear();
        return spot;
    }

    /// <summary>The window rectangle once the visible bounds stay: Windows can give those reaching above it.</summary>
    private static Rectangle Settled(IntPtr window)
    {
        Geometry.WaitForStableBounds(() => window, TimeSpan.FromMilliseconds(500));
        return Geometry.GetWindowRectangle(window);
    }

    /// <summary>The form to hover on. Windows scales it, but not for a tree: a .NET 10 tree finds the node of its tooltip at
    /// <c>PointToClient(Cursor.Position)</c>, whose pixels differ on a thread scaled at 200 %.</summary>
    private static FormHost Host(string control) => IsTree(control)
        ? new FormHost(form =>
        {
            // On the form's thread before its window is made, which is what fixes the window's awareness.
            NativeMethods.SetThreadDpiAwarenessContext(AwareThread.PerMonitorAware);
            Build(form);
        })
        : new FormHost(Build, scaled: true);

    private static HoverActions Actions(PointerParker pointer) =>
        new(pointer, new Win32HoverWindows(new ControlFinder(), Geometry),
            new StillPicture(TimeProvider.System), TimeProvider.System);

    private static bool Same(ArgbImage left, ArgbImage right) => left.Size == right.Size && left.Pixels.SequenceEqual(right.Pixels);

    private static bool IsTree(string control) => control.StartsWith("tre", StringComparison.Ordinal);

    /// <summary>Labels with and without a balloon tooltip, a tree whose selected node has one, a narrow tree whose node has none, a
    /// panel scrolled so that its first labels lie over one with a tooltip.</summary>
    private static void Build(Form form)
    {
        // The mouse must reach the form, so no other program's window that stays on top may lie over it.
        form.TopMost = true;
        ToolTip tips = new() { IsBalloon = true, InitialDelay = 250, AutoPopDelay = 10000 };
        form.Disposed += (_, _) => tips.Dispose();
        Label tipped = new() { Name = "lblTipped", Text = "Attributes", AutoSize = true, Location = new Point(40, 100) };
        tips.SetToolTip(tipped, "The attributes of the character.");
        TreeView tree = new ThemedTree { Name = "treGear", Location = new Point(40, 180), Size = new Size(220, 120), ShowNodeToolTips = true, HideSelection = false };
        TreeNode commlink = tree.Nodes.Add("Commlink");
        commlink.ToolTipText = "A commlink.";
        tree.SelectedNode = commlink;
        form.Controls.Add(tipped);
        form.Controls.Add(tree);
        // High up, so that a form Windows scales to twice its size still has it on a screen 720 pixels high.
        form.Controls.Add(new Label { Name = "lblPlain", Text = "Plain", AutoSize = true, Location = new Point(40, 140) });
        // A WinForms tree shows a node's name only if the node's right edge, from the tree's corner, lies past the tree's,
        // from its parent's: hence a panel of its own. The font and indent of 100 %, in pixels, lay it the same at 200 %.
        Font font = new("Segoe UI", 12, GraphicsUnit.Pixel);
        form.Disposed += (_, _) => font.Dispose();
        TreeView narrow = new ThemedTree { Name = "treNarrow", Size = new Size(120, 80), ShowNodeToolTips = true, HideSelection = false, Font = font, Indent = 19 };
        narrow.SelectedNode = narrow.Nodes.Add("A commlink with a long name");
        // At the top left: a form Windows does not scale can come out about half the size it asks for.
        Panel holder = new() { Name = "panNarrow", Location = new Point(40, 0), Size = narrow.Size };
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

    /// <summary>A themed tree, as the app's are, with a themed tooltip. It notes what a failed hover is told apart by.</summary>
    private sealed class ThemedTree : TreeView
    {
        private const int TvmGetToolTips = 0x1119;
        private const int TtmGetCurrentTool = 0x043B;
        private readonly Spy _spy;
        // Windows has no message that asks a tooltip whether it is active, so what it was last told is kept.
        private string _activated = "never sent";

        public ThemedTree() => _spy = new Spy(this);

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams parameters = base.CreateParams;
                parameters.ClassName = ThemedControls.TreeClass();
                return parameters;
            }
        }

        protected override void CreateHandle()
        {
            using ThemedControls themed = new();
            base.CreateHandle();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            SpiedTooltip();
        }

        protected override void WndProc(ref Message m)
        {
            using ThemedControls themed = new();
            // The notifications the tree is sent, but for those of custom drawing.
            if (m.Msg is 0x004E or 0x204E && Marshal.ReadInt32(m.LParam, 2 * IntPtr.Size) is var code && code != -12)
            {
                Note($"tree notified {code}");
            }
            else if (m.Msg is 0x0200 or 0x02A1 or 0x02A3)
            {
                NoteMouse(m);
            }

            base.WndProc(ref m);
        }

        /// <summary>The tree's tooltip window, which the spy sits on from then on; zero while it has none.</summary>
        private IntPtr SpiedTooltip()
        {
            IntPtr tip = NativeMethods.SendMessage(Handle, TvmGetToolTips, IntPtr.Zero, IntPtr.Zero);
            if (tip != IntPtr.Zero && tip != _spy.Handle)
            {
                _spy.ReleaseHandle();
                _spy.AssignHandle(tip);
            }

            return tip;
        }

        /// <summary>A mouse message, after how the window and the tooltip stand as it arrives, where that has changed.</summary>
        private void NoteMouse(Message m)
        {
            Point at = new(unchecked((int)m.LParam.ToInt64()));
            IntPtr tip = SpiedTooltip();
            string tooltip = tip == IntPtr.Zero
                ? "none"
                : $"{tip:X} visible {IsWindowVisible(tip)}, style {NativeMethods.GetWindowLong(tip, NativeMethods.GwlStyle):X}, "
                    + $"with a tool {NativeMethods.SendMessage(tip, TtmGetCurrentTool, IntPtr.Zero, IntPtr.Zero) != IntPtr.Zero}, "
                    + $"TTM_ACTIVATE {_activated}";
            Note($"[{Standing()}, tooltip {tooltip}]");
            Point cursor = PointToClient(Cursor.Position);
            Note($"tree {m.Msg:X} at {at.X},{at.Y} on '{GetNodeAt(at)?.Text}', cursor {cursor.X},{cursor.Y}");
        }

        /// <summary>What reaches the tree's tooltip window of showing, timers, the mouse and the tooltip's own messages.</summary>
        private sealed class Spy(ThemedTree tree) : NativeWindow
        {
            protected override void WndProc(ref Message m)
            {
                if (m.Msg == 0x0401)
                {
                    tree._activated = $"{m.WParam}";
                }

                if (m.Msg is 0x0018 or 0x0084 or 0x0113 or (>= 0x0200 and < 0x02B0) or (>= 0x0400 and < 0x0500) && m.Msg != TtmGetCurrentTool)
                {
                    // TTM_RELAYEVENT holds a MSG, whose second field is the message relayed. WM_TIMER names its timer.
                    Note(m.Msg == 0x0407 ? $"tip relayed {Marshal.ReadInt32(m.LParam, IntPtr.Size):X}"
                        : m.Msg is 0x0018 or 0x0113 or 0x0401 ? $"tip {m.Msg:X} {m.WParam}" : $"tip {m.Msg:X}");
                }

                base.WndProc(ref m);
                // TTM_WINDOWFROMPOINT: the tooltip asking which window is where the pointer is.
                if (m.Msg == 0x0410)
                {
                    Note($"tip finds the tree there: {m.Result == tree.Handle}");
                }
            }
        }
    }

    /// <summary>The pictures and the tooltip node of one hover.</summary>
    private sealed record Shot(ArgbImage Plain, ArgbImage Hovered, UiNode Window, UiNode Tooltip);

    /// <summary>While it lasts, this thread creates the themed common controls. <c>Application.EnableVisualStyles</c> would theme
    /// every later test and come too late after an earlier tree. The class name keeps <c>SysTreeView32</c> for UI Automation.</summary>
    private sealed class ThemedControls : IDisposable
    {
        private const string ClassName = "SysTreeView32.HoverTooltipTests";
        private static readonly IntPtr Context = CreateContext();
        private static readonly Lazy<string> Tree = new(RegisterTree);
        private readonly IntPtr _cookie;

        public ThemedControls() => _cookie = ActivateActCtx(Context, out IntPtr cookie) ? cookie : throw new Win32Exception();

        public static string TreeClass() => Tree.Value;

        public void Dispose() => DeactivateActCtx(0, _cookie);

        private static IntPtr CreateContext()
        {
            string manifest = Path.GetTempFileName();
            try
            {
                File.WriteAllText(manifest, """
                    <assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><dependency><dependentAssembly>
                      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0"
                        processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
                    </dependentAssembly></dependency></assembly>
                    """);
                ContextSource source = new() { Size = Marshal.SizeOf<ContextSource>(), Source = manifest };
                IntPtr context = CreateActCtx(ref source);
                return context != new IntPtr(-1) ? context : throw new Win32Exception();
            }
            finally
            {
                File.Delete(manifest);
            }
        }

        private static string RegisterTree()
        {
            const int treeViewClasses = 0x0002;
            const int globalClass = 0x4000;

            using ThemedControls themed = new();
            CommonControls wanted = new() { Size = Marshal.SizeOf<CommonControls>(), Classes = treeViewClasses };
            WindowClass tree = new() { Size = Marshal.SizeOf<WindowClass>() };
            if (!InitCommonControlsEx(ref wanted) || !GetClassInfoEx(IntPtr.Zero, "SysTreeView32", ref tree))
            {
                throw new Win32Exception();
            }

            IntPtr name = Marshal.StringToHGlobalUni(ClassName);
            try
            {
                tree.ClassName = name;
                tree.MenuName = IntPtr.Zero;
                tree.Instance = GetModuleHandle(IntPtr.Zero);
                tree.Style |= globalClass;
                return RegisterClassEx(ref tree) != 0 ? ClassName : throw new Win32Exception();
            }
            finally
            {
                Marshal.FreeHGlobal(name);
            }
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct ContextSource
        {
            public int Size, Flags;
            public string Source;
            public short Architecture, Language;
            public IntPtr Directory, Resource, Application, Module;
        }

        [StructLayout(LayoutKind.Sequential)] private struct CommonControls { public int Size, Classes; }

        [StructLayout(LayoutKind.Sequential)] private struct WindowClass
        {
            public int Size, Style;
            public IntPtr Procedure;
            public int ClassBytes, WindowBytes;
            public IntPtr Instance, Icon, Cursor, Background, MenuName, ClassName, SmallIcon;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateActCtx(ref ContextSource source);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool ActivateActCtx(IntPtr context, out IntPtr cookie);
        [DllImport("kernel32.dll")] private static extern bool DeactivateActCtx(int flags, IntPtr cookie);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetModuleHandle(IntPtr name);
        [DllImport("comctl32.dll")] private static extern bool InitCommonControlsEx(ref CommonControls wanted);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool GetClassInfoEx(IntPtr instance, string name, ref WindowClass found);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern ushort RegisterClassEx(ref WindowClass added);
    }

    /// <summary>While it lasts, the test's thread alone is DPI aware, as the capture runner that hovers is.</summary>
    private sealed class AwareThread : IDisposable
    {
        public static readonly IntPtr PerMonitorAware = new(-3);

        private readonly IntPtr _before = NativeMethods.SetThreadDpiAwarenessContext(PerMonitorAware);

        public void Dispose() => NativeMethods.SetThreadDpiAwarenessContext(_before);
    }
}
