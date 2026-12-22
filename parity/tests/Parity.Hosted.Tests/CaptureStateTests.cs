using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;

namespace Parity.Hosted.Tests;

/// <summary>What a capture shows does not depend on earlier input or on the time it is taken at.</summary>
public sealed class CaptureStateTests
{
    private const int ShowCues = (3 << 16) | 2;

    private static readonly WindowGeometry Geometry = new();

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

    private static DateTimePicker Picker(string name, DateTime value, int top, Action changed)
    {
        DateTimePicker picker = new() { Name = name, Format = DateTimePickerFormat.Custom, CustomFormat = "dddd, MMMM d, yyyy h:mm tt", Value = value, Location = new Point(10, top), Width = 320 };
        picker.ValueChanged += (_, _) => changed();
        return picker;
    }

    /// <summary>The time the native picker shows, which its <see cref="DateTimePicker.Value"/> does not follow.</summary>
    private static DateTime Displayed(FormHost host, string name) => host.Read<DateTimePicker, DateTime>(name, picker =>
    {
        IntPtr shared = System.Runtime.InteropServices.Marshal.AllocHGlobal(16);
        try
        {
            NativeMethods.SendMessage(picker.Handle, NativeMethods.DtmGetSystemTime, IntPtr.Zero, shared);
            return System.Runtime.InteropServices.Marshal.PtrToStructure<NativeMethods.SystemTime>(shared).ToDateTime();
        }
        finally
        {
            System.Runtime.InteropServices.Marshal.FreeHGlobal(shared);
        }
    });

    private static Bitmap Capture(IntPtr window)
    {
        Bitmap Picture() => new WindowCapturer(Geometry).Capture(window, Geometry.GetWindowRectangle(window));
        new StillPicture(TimeProvider.System).Wait(Picture, Thread.Sleep);
        return Picture();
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
