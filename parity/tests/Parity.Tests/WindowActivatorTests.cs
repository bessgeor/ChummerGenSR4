using Parity.Capture.Ui;

namespace Parity.Tests;

public sealed class WindowActivatorTests
{
    [Theory]
    [InlineData(10, false, 20, "chrome", false)]
    [InlineData(10, false, 0, "Idle", false)]
    [InlineData(10, false, 10, "ChummerGenSR4", true)]
    [InlineData(0, false, 20, "chrome", true)]
    [InlineData(0, false, 0, "Idle", true)]
    [InlineData(10, true, 20, "dwm", true)]
    [InlineData(10, false, 20, "WerFault", true)]
    public void A_lost_foreground_is_the_apps_doing_unless_the_app_is_well_and_another_program_holds_it(
        int appProcessId, bool hung, int holderProcessId, string holderName, bool causedByApp)
    {
        Assert.Equal(causedByApp, WindowActivator.IsCausedByApp(appProcessId, hung, holderProcessId, holderName));
    }

    [Fact]
    public void A_window_that_does_not_exist_is_the_apps_failure()
    {
        WindowActivationException error = WindowActivator.Lost(new IntPtr(0x7FFFFFF0), "lost");

        Assert.True(error.CausedByApp);
        Assert.Contains("the app's window is gone", error.Message);
    }

    [Fact]
    public void An_attempt_after_the_app_replaced_its_window_uses_the_new_window()
    {
        Queue<IntPtr> windows = new([new IntPtr(1), new IntPtr(2)]);
        List<IntPtr> tried = [];

        WindowActivator.Activate(windows.Dequeue, window =>
        {
            tried.Add(window);
            return window == new IntPtr(2);
        }, TimeSpan.Zero);

        Assert.Equal([new IntPtr(1), new IntPtr(2)], tried);
    }

    [Fact]
    public void A_failure_to_find_the_window_ends_the_attempts()
    {
        int lookups = 0;

        Assert.Throws<ActionFailedException>(() => WindowActivator.Activate(
            () => ++lookups == 1 ? new IntPtr(1) : throw new ActionFailedException(ActionFailureKind.WindowGone, "The app exited."),
            _ => false,
            TimeSpan.Zero));

        Assert.Equal(2, lookups);
    }
}
