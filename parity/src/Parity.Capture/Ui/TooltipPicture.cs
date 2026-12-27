using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace Parity.Capture.Ui;

/// <summary>
/// Draws a tooltip's picture over the picture of the window it belongs to, where the screen has it. A tooltip that
/// reaches outside the window grows the picture to hold both; what neither covers has one fixed colour.
/// </summary>
internal static class TooltipPicture
{
    public static readonly Color Fill = Color.Black;

    /// <summary>The size of the composed picture and where the window's and the tooltip's pictures go in it.</summary>
    /// <param name="window">The size of the window's picture, which is smaller than its bounds for an app Windows scales.</param>
    /// <param name="bounds">The window's visible bounds on the screen.</param>
    /// <param name="tooltip">The size of the tooltip's picture.</param>
    /// <param name="location">The tooltip's corner on the screen.</param>
    public static (Size Canvas, Point Window, Point Tooltip) Place(Size window, Rectangle bounds, Size tooltip, Point location)
    {
        Point at = new(
            (int)Math.Round((location.X - bounds.X) * (window.Width / (double)bounds.Width)),
            (int)Math.Round((location.Y - bounds.Y) * (window.Height / (double)bounds.Height)));
        Rectangle union = Rectangle.Union(new Rectangle(Point.Empty, window), new Rectangle(at, tooltip));
        return (union.Size, new Point(-union.X, -union.Y), new Point(at.X - union.X, at.Y - union.Y));
    }

    /// <summary>The composed picture; the tooltip's transparent pixels, outside its window region, show what lies under them.</summary>
    public static Bitmap Compose(Bitmap window, Rectangle bounds, Bitmap tooltip, Point location)
    {
        (Size canvas, Point windowAt, Point tooltipAt) = Place(window.Size, bounds, tooltip.Size, location);
        Bitmap composed = new(canvas.Width, canvas.Height, PixelFormat.Format32bppArgb);
        using Graphics graphics = Graphics.FromImage(composed);
        graphics.Clear(Fill);
        graphics.InterpolationMode = InterpolationMode.NearestNeighbor;
        graphics.PixelOffsetMode = PixelOffsetMode.Half;
        // The window's pixels are copied as they are, also those PrintWindow left transparent.
        graphics.CompositingMode = CompositingMode.SourceCopy;
        graphics.DrawImage(window, new Rectangle(windowAt, window.Size), new Rectangle(Point.Empty, window.Size), GraphicsUnit.Pixel);
        graphics.CompositingMode = CompositingMode.SourceOver;
        graphics.DrawImage(tooltip, new Rectangle(tooltipAt, tooltip.Size), new Rectangle(Point.Empty, tooltip.Size), GraphicsUnit.Pixel);
        return composed;
    }
}
