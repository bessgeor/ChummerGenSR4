using System.Drawing;
using Parity.Capture.Ui;

namespace Parity.Tests;

public sealed class StillPictureTests
{
    [Fact]
    public void The_wait_ends_with_the_first_picture_that_repeats_the_one_before_it()
    {
        Assert.Equal(4, Pictures(Color.Black, Color.Gray, Color.White, Color.White, Color.Red));
    }

    [Fact]
    public void The_wait_for_a_window_that_keeps_changing_ends_after_the_timeout()
    {
        Assert.Equal((int)(StillPicture.Timeout / StillPicture.Pause) + 1, Pictures([.. Enumerable.Range(0, 200).Select(shade => Color.FromArgb(shade, 0, 0))]));
    }

    [Fact]
    public void A_window_whose_size_changed_is_not_still()
    {
        Queue<Bitmap> sizes = new([new(1, 2), new(2, 1), new(2, 1)]);
        ManualTime time = new();

        new StillPicture(time).Wait(sizes.Dequeue, time.Advance);

        Assert.Empty(sizes);
    }

    /// <summary>How many pictures the wait takes of a window that shows these colors one after the other.</summary>
    private static int Pictures(params Color[] shown)
    {
        ManualTime time = new();
        int pictures = 0;
        new StillPicture(time).Wait(
            () =>
            {
                Bitmap picture = new(2, 2);
                picture.SetPixel(1, 1, shown[pictures++]);
                return picture;
            },
            time.Advance);
        return pictures;
    }

    private sealed class ManualTime : TimeProvider
    {
        private long _ticks;

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override long GetTimestamp() => _ticks;

        public void Advance(TimeSpan time) => _ticks += time.Ticks;
    }
}
