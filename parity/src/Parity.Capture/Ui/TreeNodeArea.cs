namespace Parity.Capture.Ui;

/// <summary>
/// Where a tree's node is on the screen. A node has no window of its own, and for a window Windows scales, whose pixels
/// are smaller than the screen's, UI Automation can give its place in the tree's own pixels: from the corner of the tree's
/// client area on the screen, or from that corner as the tree counts it. A node's rectangle is as high as the tree's items,
/// which tells whether it is in those pixels, and how far down its row lies tells from which corner.
/// </summary>
internal static class TreeNodeArea
{
    /// <param name="reported">The node's rectangle as UI Automation gives it.</param>
    /// <param name="client">The corner of the tree's client area on the screen.</param>
    /// <param name="own">That corner as the tree counts it.</param>
    /// <param name="scale">Screen pixels for one of the tree's own.</param>
    /// <param name="itemHeight">The height of the tree's items in its own pixels.</param>
    /// <param name="row">How many rows the tree shows above the node.</param>
    public static Rectangle OnScreen(Rectangle reported, Point client, Point own, double scale, int itemHeight, int row)
    {
        if (Math.Abs(reported.Height - itemHeight) >= Math.Abs(reported.Height - itemHeight * scale))
        {
            return reported;
        }

        int top = reported.Y - row * itemHeight;
        Point corner = Math.Abs(top - own.Y) < Math.Abs(top - client.Y) ? own : client;
        int Scaled(int length) => (int)Math.Round(length * scale);
        return new Rectangle(
            client.X + Scaled(reported.X - corner.X), client.Y + Scaled(reported.Y - corner.Y), Scaled(reported.Width), Scaled(reported.Height));
    }
}
