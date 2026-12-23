using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Ui;
using Parity.Cases;

namespace Parity.Hosted.Tests;

public sealed class FocusDialogTests
{
    [Fact]
    public void Moving_the_focus_to_the_status_bar_returns_when_the_app_asks_something_about_it()
    {
        int left = 0;
        using FormHost host = new(form =>
        {
            TextBox box = new() { Name = "cboSpec", Location = new Point(10, 10) };
            box.Leave += (_, _) =>
            {
                left++;
                MessageBox.Show(form, "Spend Karma?", "Spend Karma", MessageBoxButtons.YesNo);
            };
            form.Controls.Add(box);
            form.Controls.Add(new Button { Name = "cmdOther", Location = new Point(10, 60) });
            form.Controls.Add(new StatusStrip { Name = "stsStatus" });
        });
        host.Activate();
        host.Read<TextBox, bool>("cboSpec", box => box.Focus());
        WindowCapturer capturer = new(new WindowGeometry());
        DialogSafeCaller caller = host.Context.Caller;
        IntPtr bar = capturer.FindStatusBar(host.Handle);

        bool returned = caller.Run("focus", () => capturer.Focus(bar), host.CurrentWindow, DialogSafeCaller.Timeout);

        Assert.False(returned);
        host.WaitForDialog();
        host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.No);
        host.WaitUntilActive(host.Handle);
        caller.CheckKeptCalls(host.CurrentWindow);
        Assert.Equal(1, left);
        Assert.True(caller.Run("focus", () => capturer.Focus(bar), host.CurrentWindow, DialogSafeCaller.Timeout));
    }
}
