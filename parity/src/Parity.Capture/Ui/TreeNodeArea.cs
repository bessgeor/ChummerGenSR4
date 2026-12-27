namespace Parity.Capture.Ui;

/// <summary>
/// Where a tree's node is on the screen. A node has no window of its own: UI Automation can give its place as the tree
/// counts it, in the tree's own pixels, added to where the tree's client area is on the screen. For a window Windows
/// scales those pixels are smaller than the screen's, so the node would be taken to lie higher and further left than it
/// does, where the pointer finds another node or none. A node's rectangle is as high as the tree's items, which tells in
/// which pixels it was given.
/// </summary>
internal static class TreeNodeArea
{
    /// <param name="reported">The node's rectangle as UI Automation gives it.</param>
    /// <param name="client">The corner of the tree's client area on the screen.</param>
    /// <param name="scale">Screen pixels for one of the tree's own.</param>
    /// <param name="itemHeight">The height of the tree's items in its own pixels.</param>
    public static Rectangle OnScreen(Rectangle reported, Point client, double scale, int itemHeight)
    {
        if (Math.Abs(reported.Height - itemHeight) >= Math.Abs(reported.Height - itemHeight * scale))
        {
            return reported;
        }

        int Scaled(int length) => (int)Math.Round(length * scale);
        return new Rectangle(
            client.X + Scaled(reported.X - client.X), client.Y + Scaled(reported.Y - client.Y), Scaled(reported.Width), Scaled(reported.Height));
    }
}
