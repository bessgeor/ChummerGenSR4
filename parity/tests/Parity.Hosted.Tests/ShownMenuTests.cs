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

    [Fact]
    public void A_menu_whose_window_has_no_name_is_shown_without_one()
    {
        // The app creates its menus in a container, and .NET Framework, which it runs on, then answers with the site's name,
        // which is none. The .NET of this test answers with the Name instead, so this menu is given neither.
        ContextMenuStrip? unnamed = null;
        using FormHost host = new(form =>
        {
            unnamed = new ContextMenuStrip();
            unnamed.Items.Add("&Notes");
            TreeView tree = new() { Name = "treQualities", Location = new Point(10, 10), Size = new Size(200, 120), HideSelection = false };
            TreeNode node = tree.Nodes.Add("Ambidextrous");
            node.ContextMenuStrip = unnamed;
            tree.SelectedNode = node;
            form.Controls.Add(tree);
        });
        host.Activate();

        ShownMenu shown = host.Actions.ShowMenu(host.Context, "treQualities");
        using Bitmap picture = shown.Picture;

        Assert.Equal(string.Empty, shown.AutomationId);
        Assert.StartsWith("WindowsForms10.", shown.ClassName);
        Assert.Equal(["Notes"], shown.Items.Select(item => item.Name));
        Assert.False(host.Read(_ => unnamed!.Visible));
    }
}
