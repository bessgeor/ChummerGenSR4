using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;

namespace Parity.Hosted.Tests;

/// <summary>What a capture shows does not depend on earlier input or on the time it is taken at.</summary>
public sealed class CaptureStateTests
{
    private const int ShowCues = (3 << 16) | 2;

    private static readonly WindowGeometry Geometry = new();
    private static readonly TextCursor Cursor = new(Geometry);

    [Fact]
    public void A_message_box_is_captured_without_focus_rectangle_and_underlined_keys()
    {
        using FormHost host = new(form => form.Controls.Add(new TextBox { Name = "txtValue" }));
        host.Post(form => MessageBox.Show(form, "Spend 5 Karma?", "Confirm", MessageBoxButtons.YesNo, MessageBoxIcon.Question));
        IntPtr box = host.WaitForDialog();
        new WindowActivator().Activate(box);
        KeyboardCues cues = new();

        cues.Hide(box);
        using Bitmap hidden = Capture(box);
        NativeMethods.SendMessage(box, NativeMethods.WmUpdateUiState, new IntPtr(ShowCues), IntPtr.Zero);
        using Bitmap shown = Capture(box);
        cues.Hide(box);
        using Bitmap hiddenAgain = Capture(box);

        Assert.False(Same(hidden, shown));
        Assert.True(Same(hidden, hiddenAgain));
        host.Actions.AnswerMessageBox(host.Context, Parity.Cases.MessageBoxButtonRole.No);
    }

    [Fact]
    public void A_picker_with_the_current_time_shows_the_fixed_time_during_the_capture_only()
    {
        int changes = 0;
        DateTime start = DateTime.Now;
        DateTime own = new(2005, 6, 7, 8, 9, 0);
        using FormHost host = new(form =>
        {
            form.Controls.Add(Picker("datCurrent", start, 10, () => changes++));
            form.Controls.Add(Picker("datOwn", own, 50, () => changes++));
        });
        CurrentTimePickers pickers = new(TimeProvider.System);
        int changesBefore = host.Read(_ => changes);

        (DateTime current, DateTime other) = pickers.Fix(host.Handle, start, () => (Displayed(host, "datCurrent"), Displayed(host, "datOwn")));

        Assert.Equal(CurrentTimePickers.Shown, current);
        Assert.Equal(own, other);
        Assert.Equal(start, Displayed(host, "datCurrent"), TimeSpan.FromSeconds(1));
        Assert.Equal(start, host.Read<DateTimePicker, DateTime>("datCurrent", picker => picker.Value));
        Assert.Equal(changesBefore, host.Read(_ => changes));
    }

    [Fact]
    public void A_picker_gets_its_time_back_when_the_capture_fails()
    {
        DateTime start = DateTime.Now;
        using FormHost host = new(form => form.Controls.Add(Picker("datCurrent", start, 10, () => { })));

        Assert.Throws<InvalidOperationException>(() =>
            new CurrentTimePickers(TimeProvider.System).Fix<int>(host.Handle, start, () => throw new InvalidOperationException("no capture")));

        Assert.Equal(start, Displayed(host, "datCurrent"), TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void A_picker_that_does_not_allow_the_fixed_time_is_captured_as_it_is()
    {
        DateTime start = DateTime.Now;
        using FormHost host = new(form =>
        {
            DateTimePicker picker = Picker("datCurrent", start, 10, () => { });
            picker.MinDate = new DateTime(2020, 1, 1);
            form.Controls.Add(picker);
        });

        DateTime shown = new CurrentTimePickers(TimeProvider.System).Fix(host.Handle, start, () => Displayed(host, "datCurrent"));

        Assert.Equal(start, shown, TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void Pickers_opened_at_different_times_are_captured_alike()
    {
        using FormHost host = new(form => form.Controls.Add(Picker("datCurrent", DateTime.Now, 10, () => { })));
        CurrentTimePickers pickers = new(TimeProvider.System);
        DateTime start = DateTime.Now.AddHours(-30);

        using Bitmap first = pickers.Fix(host.Handle, start, () => Capture(host.Handle));
        host.Read<DateTimePicker, bool>("datCurrent", picker => (picker.Value = DateTime.Now.AddHours(-20)) != default);
        using Bitmap second = pickers.Fix(host.Handle, start, () => Capture(host.Handle));

        Assert.True(Same(first, second));
    }

    [Fact]
    public void A_list_row_with_the_current_time_shows_the_fixed_time_during_the_capture_only()
    {
        DateTime start = DateTime.Now;
        int changes = 0;
        // The app's list sorts itself, which a changed text must not start.
        using FormHost host = new(form =>
        {
            ListView list = new() { Name = "lstKarma", View = View.Details, Sorting = SortOrder.Descending, FullRowSelect = true, Location = new Point(10, 10), Size = new Size(400, 200) };
            list.Columns.Add("Date", 150);
            list.Columns.Add("Amount", 60);
            list.Columns.Add("Reason", 150);
            list.Items.Add(new ListViewItem([start.ToString("g"), "5", "Run"]));
            list.Items.Add(new ListViewItem(["9/19/2010 5:50 PM", "12", "Ratio 3:4"]));
            list.ItemSelectionChanged += (_, _) => changes++;
            list.AfterLabelEdit += (_, _) => changes++;
            form.Controls.Add(list);
        });
        CurrentTimeLists lists = new(TimeProvider.System);
        List<string> before = Rows(host);

        List<string> during = lists.Fix(host.Handle, start, () => Rows(host));

        string current = start.ToString("g");
        string shown = CurrentTimePickers.Shown.ToString("g");
        Assert.Contains(before, row => row.StartsWith(current, StringComparison.Ordinal));
        Assert.Equal(before.Select(row => row.Replace(current, shown, StringComparison.Ordinal)), during);
        Assert.Equal(before, Rows(host));
        Assert.Equal(before.Count, host.Read<ListView, int>("lstKarma", list => list.Items.Count));
        Assert.Contains(current, host.Read<ListView, List<string>>("lstKarma", list => [.. list.Items.Cast<ListViewItem>().Select(item => item.Text)]));
        Assert.Equal(0, changes);
    }

    [Fact]
    public void Lists_filled_at_different_times_are_captured_alike()
    {
        using FormHost host = new(form =>
        {
            ListView list = new() { Name = "lstKarma", View = View.Details, Location = new Point(10, 10), Size = new Size(400, 200) };
            list.Columns.Add("Date", 150);
            list.Items.Add(DateTime.Now.ToString("g"));
            form.Controls.Add(list);
        });
        CurrentTimeLists lists = new(TimeProvider.System);
        DateTime start = DateTime.Now.AddHours(-30);

        using Bitmap first = lists.Fix(host.Handle, start, () => Capture(host.Handle));
        host.Read<ListView, string>("lstKarma", list => list.Items[0].Text = DateTime.Now.AddHours(-20).ToString("g"));
        using Bitmap second = lists.Fix(host.Handle, start, () => Capture(host.Handle));
        using Bitmap own = Capture(host.Handle);

        Assert.True(Same(first, second));
        Assert.False(Same(first, own));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void The_blink_of_the_text_cursor_does_not_decide_a_capture(bool scaled)
    {
        using FormHost host = new(form => form.Controls.Add(new TextBox { Name = "txtValue", Location = new Point(400, 300) }), scaled);
        host.Activate();

        List<Bitmap> blinking = BlinkPhases(host, () => Picture(host.Handle, null));
        List<Bitmap> steady = BlinkPhases(host, () => Picture(host.Handle, Cursor));
        try
        {
            Assert.Contains(blinking, picture => !Same(blinking[0], picture));
            Assert.Contains(blinking, picture => Same(steady[0], picture));
            Assert.All(steady, picture => Assert.True(Same(steady[0], picture)));
        }
        finally
        {
            blinking.Concat(steady).ToList().ForEach(picture => picture.Dispose());
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void The_text_cursor_is_found_in_the_empty_text_box_with_the_focus(bool scaled)
    {
        using FormHost host = new(
            form =>
            {
                form.Controls.Add(new TextBox { Name = "txtFirst", Location = new Point(10, 10) });
                form.Controls.Add(new TextBox { Name = "txtSecond", Location = new Point(400, 300) });
            },
            scaled);
        host.Activate();

        foreach (string name in new[] { "txtFirst", "txtSecond" })
        {
            Rectangle box = host.Read<TextBox, Rectangle>(name, control =>
            {
                control.Focus();
                Rectangle inside = control.RectangleToScreen(control.ClientRectangle);
                Point corner = control.FindForm()!.Location;
                inside.Offset(-corner.X, -corner.Y);
                return inside;
            });
            Rectangle cursor = ShownCursor(host);

            Assert.True(cursor.Width > 0 && cursor.Height > 0, $"No text cursor shows in {name}.");
            Assert.True(box.Contains(cursor), $"{cursor} is not in {box}.");
        }
    }

    [Fact]
    public void A_text_cursor_that_is_scrolled_out_of_view_is_not_painted()
    {
        using FormHost host = new(form =>
        {
            Panel panel = new() { Size = new Size(200, 60) };
            panel.Controls.Add(new TextBox { Name = "txtValue", Location = new Point(10, 80) });
            form.Controls.Add(panel);
        });
        host.Activate();
        host.Read<TextBox, bool>("txtValue", box => box.Focus());

        Rectangle cursor = Cursor.Find(host.Handle);

        Assert.True(cursor.Width <= 0 || cursor.Height <= 0);
    }

    [Fact]
    public void Without_a_text_cursor_nothing_is_painted()
    {
        using FormHost host = new(form => form.Controls.Add(new Button { Name = "cmdOk" }));
        host.Activate();

        Assert.Equal(Rectangle.Empty, Cursor.Find(host.Handle));
    }

    /// <summary>The text cursor once it shows, since a form that was just activated can still be handling that; empty after 5 s.</summary>
    private static Rectangle ShownCursor(FormHost host)
    {
        Rectangle cursor = Rectangle.Empty;
        SpinWait.SpinUntil(() => (cursor = Cursor.Find(host.Handle)) is { Width: > 0, Height: > 0 }, TimeSpan.FromSeconds(5));
        return cursor;
    }

    /// <summary>A picture at each of several times after the text box got the focus, which is when its cursor starts to blink.</summary>
    private static List<Bitmap> BlinkPhases(FormHost host, Func<Bitmap> picture)
    {
        List<Bitmap> pictures = [];
        int blink = SystemInformation.CaretBlinkTime;
        Assert.True(blink > 0, "This test needs a text cursor that blinks: see the keyboard settings of Windows.");
        for (int eighth = 0; eighth < 16; eighth++)
        {
            host.Read(form => form.ActiveControl = null);
            host.Read<TextBox, bool>("txtValue", box => box.Focus());
            Thread.Sleep(blink * eighth / 8);
            pictures.Add(picture());
        }

        return pictures;
    }

    /// <summary>What the native list shows, a row per line, which the items of the <see cref="ListView"/> do not follow.</summary>
    private static List<string> Rows(FormHost host) => host.Read<ListView, List<string>>("lstKarma", list =>
        [.. Enumerable.Range(0, list.Items.Count).Select(row => string.Join('|', Enumerable.Range(0, list.Columns.Count).Select(column => CellText(list.Handle, row, column))))]);

    private static string CellText(IntPtr list, int row, int column)
    {
        const int Length = 260;
        IntPtr text = Marshal.AllocHGlobal(Length * sizeof(char));
        IntPtr item = Marshal.AllocHGlobal(88);
        try
        {
            Marshal.Copy(new byte[88], 0, item, 88);
            Marshal.WriteInt32(item, 8, column);
            Marshal.WriteIntPtr(item, 24, text);
            Marshal.WriteInt32(item, 32, Length);
            int read = (int)NativeMethods.SendMessage(list, NativeMethods.LvmGetItemText, new IntPtr(row), item);
            return Marshal.PtrToStringUni(text, read);
        }
        finally
        {
            Marshal.FreeHGlobal(item);
            Marshal.FreeHGlobal(text);
        }
    }

    private static DateTimePicker Picker(string name, DateTime value, int top, Action changed)
    {
        DateTimePicker picker = new() { Name = name, Format = DateTimePickerFormat.Custom, CustomFormat = "dddd, MMMM d, yyyy h:mm tt", Value = value, Location = new Point(10, top), Width = 320 };
        picker.ValueChanged += (_, _) => changed();
        return picker;
    }

    /// <summary>The time the native picker shows, which its <see cref="DateTimePicker.Value"/> does not follow.</summary>
    private static DateTime Displayed(FormHost host, string name) => host.Read<DateTimePicker, DateTime>(name, picker =>
    {
        IntPtr shared = Marshal.AllocHGlobal(16);
        try
        {
            NativeMethods.SendMessage(picker.Handle, NativeMethods.DtmGetSystemTime, IntPtr.Zero, shared);
            return Marshal.PtrToStructure<NativeMethods.SystemTime>(shared).ToDateTime();
        }
        finally
        {
            Marshal.FreeHGlobal(shared);
        }
    });

    private static Bitmap Picture(IntPtr window, TextCursor? cursor) =>
        new WindowCapturer(Geometry).Capture(window, Geometry.GetWindowRectangle(window), cursor);

    private static Bitmap Capture(IntPtr window)
    {
        new StillPicture(TimeProvider.System).Wait(() => Picture(window, null), Thread.Sleep);
        return Picture(window, null);
    }

    private static bool Same(Bitmap left, Bitmap right)
    {
        Assert.Equal(left.Size, right.Size);
        for (int y = 0; y < left.Height; y++)
        {
            for (int x = 0; x < left.Width; x++)
            {
                if (left.GetPixel(x, y) != right.GetPixel(x, y))
                {
                    return false;
                }
            }
        }

        return true;
    }
}
