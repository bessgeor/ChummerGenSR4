using System.Runtime.InteropServices;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Shows the text cursor of a window in every capture, whatever half of its blink it is in. Windows tells whether an app
/// shows its cursor, but not whether the cursor is in the lit half, so nobody can wait for it to appear, and Windows lets
/// only the app itself hide it. So the place of the cursor is painted over: a picture taken in either half looks the same,
/// and still tells which text box has the focus and where in its text the cursor is.
/// </summary>
internal sealed class TextCursor(WindowGeometry geometry)
{
    private const uint CursorShown = 1;

    /// <summary>Paints the cursor into a picture of the whole window as the window itself measures it.</summary>
    public void Paint(IntPtr window, Bitmap rendered)
    {
        Rectangle cursor = Find(window);
        if (cursor.Width > 0 && cursor.Height > 0)
        {
            using Graphics graphics = Graphics.FromImage(rendered);
            graphics.FillRectangle(Brushes.Black, cursor);
        }
    }

    /// <summary>
    /// Where the cursor is in the window, from the window's own corner and in its own pixels, which are not the screen's
    /// for an app that Windows scales. Without the part that is scrolled out of view; empty when the app shows no cursor.
    /// </summary>
    public Rectangle Find(IntPtr window) => geometry.InPixelsOf(window, () =>
    {
        NativeMethods.GuiThreadInfo info = new() { Size = Marshal.SizeOf<NativeMethods.GuiThreadInfo>() };
        if (!NativeMethods.GetGUIThreadInfo(NativeMethods.GetWindowThreadProcessId(window, out _), ref info)
            || (info.Flags & CursorShown) == 0
            || (info.Caret != window && !NativeMethods.IsChild(window, info.Caret))
            || OnScreen(info.Caret, info.CaretBounds) is not { } cursor)
        {
            return Rectangle.Empty;
        }

        // A box can be scrolled out of the panel it is in, and its text out of the box.
        for (IntPtr around = info.Caret; ; around = NativeMethods.GetParent(around))
        {
            if (!NativeMethods.GetClientRect(around, out NativeMethods.Rect client) || OnScreen(around, client) is not { } visible)
            {
                return Rectangle.Empty;
            }

            cursor.Intersect(visible);
            if (around == window)
            {
                break;
            }
        }

        Rectangle whole = geometry.GetWindowRectangle(window);
        cursor.Offset(-whole.X, -whole.Y);
        return cursor;
    });

    /// <summary>A rectangle inside a window as one on the screen; null when the window is gone.</summary>
    private static Rectangle? OnScreen(IntPtr window, NativeMethods.Rect inside)
    {
        NativeMethods.PointStruct origin = default;
        return NativeMethods.ClientToScreen(window, ref origin)
            ? Rectangle.FromLTRB(origin.X + inside.Left, origin.Y + inside.Top, origin.X + inside.Right, origin.Y + inside.Bottom)
            : null;
    }
}
