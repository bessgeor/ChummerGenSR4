using Parity.Capture.Ui;

namespace Parity.Tests;

public sealed class CaretPhaseTests
{
    private static readonly TimeSpan Blink = TimeSpan.FromMilliseconds(500);

    [Theory]
    [InlineData(100, 400)]
    [InlineData(700, 800)]
    public void A_blinking_cursor_is_waited_for_until_it_appears(int startMilliseconds, int appearsAfterMilliseconds)
    {
        // Hidden in the first half of each second; the wait starts in a hidden and in a visible half.
        double end = Wait(at => (at + startMilliseconds) % 1000 >= 500, out bool? visible);

        Assert.True(visible);
        Assert.InRange(end, appearsAfterMilliseconds, appearsAfterMilliseconds + 10);
    }

    [Fact]
    public void A_cursor_that_does_not_blink_is_waited_for_a_little_longer_than_a_blink()
    {
        Assert.InRange(Wait(_ => true, out _), 600, 640);
    }

    [Fact]
    public void A_cursor_that_stays_hidden_ends_the_wait()
    {
        Assert.InRange(Wait(_ => false, out _), 2000, 2010);
    }

    [Fact]
    public void Without_a_cursor_nothing_is_waited_for()
    {
        Assert.Equal(0, Wait(_ => null, out _));
    }

    /// <summary>The milliseconds waited, and the state of the cursor at the end.</summary>
    private static double Wait(Func<double, bool?> visibleAt, out bool? visible)
    {
        ManualTime time = new();
        new CaretPhase(time).WaitUntilVisible(() => visibleAt(time.Milliseconds), Blink, time.Advance);
        visible = visibleAt(time.Milliseconds);
        return time.Milliseconds;
    }

    private sealed class ManualTime : TimeProvider
    {
        private long _ticks;

        public double Milliseconds => TimeSpan.FromTicks(_ticks).TotalMilliseconds;

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override long GetTimestamp() => _ticks;

        public void Advance(TimeSpan time) => _ticks += time.Ticks;
    }
}
