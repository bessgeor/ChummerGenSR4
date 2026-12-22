using System.Diagnostics;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>Waits until the pointer has rested for <see cref="Rest"/>, for at most <see cref="Limit"/>.</summary>
internal sealed class PointerRest : IPointerRest
{
    private static readonly TimeSpan Rest = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan Limit = TimeSpan.FromMinutes(2);

    public void Wait()
    {
        Stopwatch total = Stopwatch.StartNew();
        Stopwatch still = Stopwatch.StartNew();
        NativeMethods.GetCursorPos(out NativeMethods.PointStruct last);
        while (still.Elapsed < Rest && total.Elapsed < Limit)
        {
            Thread.Sleep(200);
            NativeMethods.GetCursorPos(out NativeMethods.PointStruct current);
            if (current.X != last.X || current.Y != last.Y)
            {
                last = current;
                still.Restart();
            }
        }
    }
}
