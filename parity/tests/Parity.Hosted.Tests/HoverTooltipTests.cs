using System.ComponentModel;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;
using Parity.Contracts.UiTree;
using Parity.Imaging;

namespace Parity.Hosted.Tests;

/// <summary>
/// A hover as the capture runner performs it, on real tooltips: the tooltip is in the capture and in its tree, and the
/// pointer goes back. The form is scaled by Windows as the app's windows are, but for the hovers on a tree (see
/// <c>Host</c>). These tests show a window and move the pointer, so they need the interactive desktop to themselves.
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
        using AwareThread aware = new();
        using FormHost host = Host(control);
        host.Activate();
        PointerParker pointer = new();
        Point spot = pointer.Park(Settled(host.Handle));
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

        Rectangle found = Assert.Single(new Win32HoverWindows(new ControlFinder(), Geometry).FindHoverAreas(() => host.Handle, "treGear")).Bounds;

        // Top and height tell: the middle of a rectangle in the wrong pixels can still lie on a node at the top.
        string where = $"The node is at {node} in its tree at {client.X}, {client.Y}, {scale:0.##} screen pixels to one, and was found at {found}.";
        Assert.True(Math.Abs(found.Y - client.Y - node.Y * scale) <= scale && Math.Abs(found.Height - node.Height * scale) <= scale, where);
    }

    /// <summary>The failure of a hover on the control, after which the pointer is where it was parked.</summary>
    private static ActionFailedException Refused(string control)
    {
        using AwareThread aware = new();
        using FormHost host = Host(control);
        host.Activate();
        PointerParker pointer = new();
        Point spot = pointer.Park(Settled(host.Handle));
        SessionHover session = new(Actions(pointer));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => session.Start(host.Context, control, spot));

        if (!error.Message.Contains("only repeats the name", StringComparison.Ordinal))
        {
            Assert.Fail($"{error.Message} {Facts(host, control)}");
        }

        pointer.EnsureAt(spot);
        return error;
    }

    private static (ArgbImage Plain, ArgbImage Hovered, UiNode Tooltip) Run(string control, TimeSpan untilCapture = default)
    {
        using AwareThread aware = new();
        using FormHost host = Host(control);
        host.Activate();
        new KeyboardCues().Hide(host.Handle);
        PointerParker pointer = new();
        Point spot = pointer.Park(Settled(host.Handle));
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
        Explained(host, control, () =>
        {
            session.Start(host.Context, control, spot);
            return session.Resting;
        });
        Thread.Sleep(untilCapture);
        using Bitmap hovered = Explained(host, control, () => session.Capture(Take));
        IReadOnlyList<UiNode> tree = session.Describe(new UiTreeReader().Read(host.Handle));
        session.LeaveCaptured();
        pointer.EnsureAt(spot);
        return (ArgbImage.FromBitmap(plain), ArgbImage.FromBitmap(hovered), tree[^1]);
    }

    /// <summary>
    /// The window rectangle of a form once its visible bounds stay as they are. These tests picture the form and park the
    /// pointer by the window rectangle, not by the visible bounds as the capture runner does: for such a form Windows can
    /// go on giving visible bounds that reach above its window rectangle, of which no picture can be taken. So the
    /// pictures hold the invisible resize borders too, and two runs have the same size whatever those bounds are.
    /// </summary>
    private static Rectangle Settled(IntPtr window)
    {
        Geometry.WaitForStableBounds(() => window, TimeSpan.FromMilliseconds(500));
        return Geometry.GetWindowRectangle(window);
    }

    /// <summary>
    /// The form to hover the control on. Windows scales it on a screen above 100 %, but not for a tree. A Windows Forms
    /// tree looks up the node of its tooltip at <c>PointToClient(Cursor.Position)</c>, and on a screen at 200 %
    /// <c>Cursor.Position</c> of .NET 10 gave screen pixels on a thread Windows scales, where <c>PointToClient</c> takes
    /// scaled ones. So the trees' form counts in screen pixels, as both then do.
    /// </summary>
    private static FormHost Host(string control) => control.StartsWith("tre", StringComparison.Ordinal)
        ? new FormHost(form =>
        {
            // On the form's thread before its window is made, which is what fixes the window's awareness.
            NativeMethods.SetThreadDpiAwarenessContext(AwareThread.PerMonitorAware);
            Build(form);
        })
        : new FormHost(Build, scaled: true);

    /// <summary>What <paramref name="hover"/> gives; a tree's failure comes with what tells its causes apart.</summary>
    private static T Explained<T>(FormHost host, string control, Func<T> hover)
    {
        try
        {
            return hover();
        }
        catch (ActionFailedException error) when (control.StartsWith("tre", StringComparison.Ordinal))
        {
            Assert.Fail($"{error.Message} {Facts(host, control)}");
            throw;
        }
    }

    /// <summary>
    /// Which common controls the tree is of, whether it has a tooltip window, what reached it of the mouse and of that
    /// tooltip, where it saw the pointer when its text was asked for, where its selected node is, which window is at the
    /// middle of that node, whether that window stays on top, and where the form is.
    /// </summary>
    private static string Facts(FormHost host, string control)
    {
        const int getToolTips = 0x1119;
        const int setExtendedStyle = 0x112C;
        const int getExtendedStyle = 0x112D;
        const int doubleBuffer = 0x0004;

        IntPtr tree = host.Read<WatchedTree, IntPtr>(control, watched => watched.Handle);
        string reached = host.Read<WatchedTree, string>(
            control,
            watched => $"{watched.Moves} mouse moves, {watched.TextRequests} requests for a tooltip text and {watched.Shows} tooltips about to show; "
                + $"at the last request {watched.Asked}; its selected node at {watched.SelectedNode?.Bounds}");
        IntPtr tooltip = NativeMethods.SendMessage(tree, getToolTips, IntPtr.Zero, IntPtr.Zero);
        // Only the themed common controls keep an extended style of a tree.
        NativeMethods.SendMessage(tree, setExtendedStyle, doubleBuffer, doubleBuffer);
        bool themed = ((int)NativeMethods.SendMessage(tree, getExtendedStyle, IntPtr.Zero, IntPtr.Zero) & doubleBuffer) != 0;

        string under = "no selected node on screen";
        IReadOnlyList<HoverArea> areas = new Win32HoverWindows(new ControlFinder(), Geometry).FindHoverAreas(() => host.Handle, control);
        if (areas.Count > 0)
        {
            Rectangle area = areas[0].Bounds;
            Point middle = new(area.Left + area.Width / 2, area.Top + area.Height / 2);
            IntPtr window = NativeMethods.WindowFromPoint(new NativeMethods.PointStruct { X = middle.X, Y = middle.Y });
            StringBuilder className = new(256);
            NativeMethods.GetClassName(window, className, className.Capacity);
            under = window == tree ? "the tree" : $"a window of class {className}";
            under += areas[0].Node is null ? " (UI Automation did not see a tree)" : "";
            const int root = 2;
            const int extendedStyle = -20;
            const int topmost = 0x0008;
            bool onTop = (NativeMethods.GetWindowLong(GetAncestor(window, root), extendedStyle) & topmost) != 0;
            under += $", which stays on top: {onTop}; the middle is {middle}, the form {Geometry.GetVisibleBounds(host.Handle)}";
        }

        return $"[themed tree: {themed}; tooltip window of the tree: {tooltip != IntPtr.Zero}; "
            + $"the tree had {reached}; under the node's middle: {under}; the form is in the foreground: "
            + $"{NativeMethods.GetForegroundWindow() == host.Handle}]";
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr window, int flags);

    private static HoverActions Actions(PointerParker pointer) =>
        new(pointer, new Win32HoverWindows(new ControlFinder(), Geometry), new StillPicture(TimeProvider.System), TimeProvider.System);

    private static bool Same(ArgbImage left, ArgbImage right) => left.Size == right.Size && left.Pixels.SequenceEqual(right.Pixels);

    /// <summary>
    /// A label with a balloon tooltip, a tree whose selected node has one, a label with none, a narrow tree whose selected
    /// node has none, and a panel scrolled so that its first labels lie over a label above it that has a tooltip too.
    /// </summary>
    private static void Build(Form form)
    {
        // The mouse must reach the form: another program's window that stays on top, such as a floating video, would
        // else lie over it even with the form in the foreground.
        form.TopMost = true;
        ToolTip tips = new() { IsBalloon = true, InitialDelay = 250, AutoPopDelay = 10000 };
        form.Disposed += (_, _) => tips.Dispose();
        Label tipped = new() { Name = "lblTipped", Text = "Attributes", AutoSize = true, Location = new Point(40, 100) };
        tips.SetToolTip(tipped, "The attributes of the character.");
        TreeView tree = new WatchedTree { Name = "treGear", Location = new Point(40, 180), Size = new Size(220, 120), ShowNodeToolTips = true, HideSelection = false };
        TreeNode commlink = tree.Nodes.Add("Commlink");
        commlink.ToolTipText = "A commlink.";
        tree.SelectedNode = commlink;
        form.Controls.Add(tipped);
        form.Controls.Add(tree);
        // High up, so that a form Windows scales to twice its size still has it on a screen 720 pixels high.
        form.Controls.Add(new Label { Name = "lblPlain", Text = "Plain", AutoSize = true, Location = new Point(40, 140) });
        // A WinForms tree shows the name of a node without tooltip text only when the node's right edge, in the tree's own
        // coordinates, lies past the tree's, in its parent's: so the tree sits at the corner of a panel of its own, where
        // both count from the same place. It is wide enough that the middle of the node is still on it.
        // Its font and indent are those of 100 %, in pixels, so that the node lies the same way on a screen above it.
        Font font = new("Segoe UI", 12, GraphicsUnit.Pixel);
        form.Disposed += (_, _) => font.Dispose();
        TreeView narrow = new WatchedTree
        {
            Name = "treNarrow",
            Size = new Size(120, 80),
            ShowNodeToolTips = true,
            HideSelection = false,
            Font = font,
            Indent = 19,
        };
        narrow.SelectedNode = narrow.Nodes.Add("A commlink with a long name");
        // At the top left: the trees' form, which Windows does not scale, can come out about half the size it asks for,
        // and what lies further right or lower is then outside it.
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

    /// <summary>
    /// A themed tree, as the app's are, that counts what reaches it of the mouse and of its tooltip. Its window is of the
    /// themed class, and every message is handled with the themed controls in effect, so its tooltip is themed too.
    /// </summary>
    private sealed class WatchedTree : TreeView
    {
        public int Moves;
        public int TextRequests;
        public int Shows;
        public string Asked = "none";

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

        protected override void WndProc(ref Message m)
        {
            using ThemedControls themed = new();
            const int mouseMove = 0x0200;
            const int notify = 0x004E;
            if (m.Msg == mouseMove)
            {
                Moves++;
            }
            else if (m.Msg == notify)
            {
                // The notification's code follows the sender's window and number.
                int code = Marshal.ReadInt32(m.LParam, 2 * IntPtr.Size);
                if (code is -520 or -530)
                {
                    TextRequests++;
                    // What the tree goes by to find the node whose text it gives.
                    Asked = $"the pointer at {Cursor.Position}, in the tree {PointToClient(Cursor.Position)}";
                }
                else if (code == -521)
                {
                    Shows++;
                }
            }

            base.WndProc(ref m);
        }
    }

    /// <summary>
    /// While it lasts, this thread creates the themed common controls. <c>Application.EnableVisualStyles</c> would not do:
    /// Windows Forms registers a control's window class once in a process, so it comes too late after an earlier test with
    /// a tree, and it cannot be undone, so every later test would be themed. So the themed tree's class is registered under
    /// a name of its own, on which Windows Forms builds its class for these trees only. The name keeps
    /// <c>SysTreeView32</c>, by which UI Automation can tell what the window is.
    /// </summary>
    private sealed class ThemedControls : IDisposable
    {
        private const string ClassName = "SysTreeView32.HoverTooltipTests";
        private static readonly IntPtr Context = CreateContext();
        private static readonly Lazy<string> Tree = new(RegisterTree);
        private readonly IntPtr _cookie;

        public ThemedControls()
        {
            if (!ActivateActCtx(Context, out _cookie))
            {
                throw new Win32Exception();
            }
        }

        public static string TreeClass() => Tree.Value;

        public void Dispose() => DeactivateActCtx(0, _cookie);

        private static IntPtr CreateContext()
        {
            string manifest = Path.GetTempFileName();
            try
            {
                File.WriteAllText(manifest, """
                    <assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
                      <dependency>
                        <dependentAssembly>
                          <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0"
                            processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
                        </dependentAssembly>
                      </dependency>
                    </assembly>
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

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct ContextSource
        {
            public int Size;
            public int Flags;
            public string Source;
            public short Architecture;
            public short Language;
            public IntPtr Directory;
            public IntPtr Resource;
            public IntPtr Application;
            public IntPtr Module;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct CommonControls
        {
            public int Size;
            public int Classes;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WindowClass
        {
            public int Size;
            public int Style;
            public IntPtr Procedure;
            public int ClassBytes;
            public int WindowBytes;
            public IntPtr Instance;
            public IntPtr Icon;
            public IntPtr Cursor;
            public IntPtr Background;
            public IntPtr MenuName;
            public IntPtr ClassName;
            public IntPtr SmallIcon;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateActCtx(ref ContextSource source);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ActivateActCtx(IntPtr context, out IntPtr cookie);

        [DllImport("kernel32.dll")]
        private static extern bool DeactivateActCtx(int flags, IntPtr cookie);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr GetModuleHandle(IntPtr name);

        [DllImport("comctl32.dll")]
        private static extern bool InitCommonControlsEx(ref CommonControls wanted);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool GetClassInfoEx(IntPtr instance, string name, ref WindowClass found);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern ushort RegisterClassEx(ref WindowClass added);
    }

    /// <summary>
    /// While it lasts, the test's thread is DPI aware, as the capture runner that hovers is: the pointer, the window bounds
    /// and UI Automation then count in the same pixels on a scaled screen. Only the thread, so that the process stays as its
    /// other tests find it.
    /// </summary>
    private sealed class AwareThread : IDisposable
    {
        public static readonly IntPtr PerMonitorAware = new(-3);

        private readonly IntPtr _before = NativeMethods.SetThreadDpiAwarenessContext(PerMonitorAware);

        public void Dispose() => NativeMethods.SetThreadDpiAwarenessContext(_before);
    }
}
