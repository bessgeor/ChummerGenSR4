using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Ui;
using Parity.Imaging;

namespace Parity.Hosted.Tests;

/// <summary>A context menu as the capture runner shows it, on a real menu of a tree node.</summary>
public sealed class ShownMenuTests
{
    [Fact]
    public void A_shown_menu_is_named_by_its_window_pictured_and_left_closed()
    {
        ContextMenuStrip? quality = null;
        int invoked = 0;
        using FormHost host = new(form =>
        {
            // The window's name is not that of what holds the menu, as with many of the app's menus.
            quality = new ContextMenuStrip { Name = "cmsWeapon" };
            quality.Items.Add(new ToolStripMenuItem("&Notes", null, (_, _) => invoked++) { Name = "tsNotes" });
            quality.Items.Add(new ToolStripMenuItem("&Sell Item", null, (_, _) => invoked++) { Name = "tsSell" });
            TreeView tree = new() { Name = "treQualities", Location = new Point(10, 10), Size = new Size(200, 120), HideSelection = false };
            TreeNode node = tree.Nodes.Add("Ambidextrous");
            node.ContextMenuStrip = quality;
            tree.SelectedNode = node;
            form.Controls.Add(tree);
        });
        host.Activate();

        ShownMenu shown = host.Actions.ShowMenu(host.Context, "treQualities");
        using Bitmap picture = shown.Picture;

        Assert.Equal("cmsWeapon", shown.AutomationId);
        Assert.StartsWith("WindowsForms10.", shown.ClassName);
        Assert.Equal(["Notes", "Sell Item"], shown.Items.Select(item => item.Name));
        Assert.All(shown.Items, item => Assert.False(item.Bounds.IsEmpty));
        Assert.False(shown.Bounds.IsEmpty);
        Assert.True(ArgbImage.FromBitmap(picture).Pixels.ToArray().Distinct().Count() > 1, "The picture of the menu is of one colour.");
        Assert.False(host.Read(_ => quality!.Visible));
        Assert.Equal(0, host.Read(_ => invoked));
    }
}
