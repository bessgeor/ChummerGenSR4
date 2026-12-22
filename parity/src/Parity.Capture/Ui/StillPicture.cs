using Parity.Imaging;

namespace Parity.Capture.Ui;

/// <summary>
/// Waits until a window looks the same in two pictures in a row. A picture taken while the window paints shows a part of
/// it as it was before, or empty.
/// </summary>
internal sealed class StillPicture(TimeProvider time)
{
    public static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(50);
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);

    /// <summary>Returns once a picture equals the one before it, or after <see cref="Timeout"/> for a window that keeps changing.</summary>
    public void Wait(Func<Bitmap> picture, Action<TimeSpan> sleep)
    {
        long start = time.GetTimestamp();
        ArgbImage previous = Take(picture);
        while (time.GetElapsedTime(start) < Timeout)
        {
            sleep(Pause);
            ArgbImage next = Take(picture);
            if (previous.Size == next.Size && previous.Pixels.SequenceEqual(next.Pixels))
            {
                return;
            }

            previous = next;
        }
    }

    private static ArgbImage Take(Func<Bitmap> picture)
    {
        using Bitmap taken = picture();
        return ArgbImage.FromBitmap(taken);
    }
}
