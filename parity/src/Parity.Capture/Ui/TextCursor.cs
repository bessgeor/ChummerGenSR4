using System.Runtime.InteropServices;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Shows the text cursor of a window in every capture, whatever half of its blink it is in. Windows tells whether an app
/// shows its cursor, but not whether the cursor is in the lit half, so nobody can wait for it to appear, and Windows lets
/// only the app itself hide it. So the place of the cursor is painted over: a picture taken in either half looks the same,
/// and still tells which text box has the focus and where in its text the cursor is.
/// </summary>
internal sealed class TextCursor
{
    private const uint CursorShown = 1;

    /// <summary>Paints the cursor into <paramref name="picture"/>, a picture of <paramref name="bounds"/> of the window. One the app hides is not painted.</summary>
    public void Paint(IntPtr window, Rectangle bounds, Bitmap picture)
    {
        Rectangle cursor = OnScreen(window);
        if (cursor.Width > 0 && cursor.Height > 0)
        {
            using Graphics graphics = Graphics.FromImage(picture);
            graphics.FillRectangle(Brushes.Black, cursor with { X = cursor.X - bounds.X, Y = cursor.Y - bounds.Y });
        }
    }

    /// <summary>The part of the cursor inside its window, since one that is scrolled out of view lies outside; empty when the window's thread shows none.</summary>
    private static Rectangle OnScreen(IntPtr window)
    {
        NativeMethods.GuiThreadInfo info = new() { Size = Marshal.SizeOf<NativeMethods.GuiThreadInfo>() };
        NativeMethods.PointStruct origin = default;
        if (!NativeMethods.GetGUIThreadInfo(NativeMethods.GetWindowThreadProcessId(window, out _), ref info)
            || info.Caret == IntPtr.Zero
            || (info.Flags & CursorShown) == 0
            || !NativeMethods.GetClientRect(info.Caret, out NativeMethods.Rect client)
            || !NativeMethods.ClientToScreen(info.Caret, ref origin))
        {
            return Rectangle.Empty;
        }

        Rectangle cursor = Rectangle.Intersect(ToRectangle(info.CaretBounds), ToRectangle(client));
        cursor.Offset(origin.X, origin.Y);
        return cursor;
    }

    private static Rectangle ToRectangle(NativeMethods.Rect rect) => Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
}
