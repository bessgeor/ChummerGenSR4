using System.Drawing;
using System.Windows.Forms;
using Xunit;

namespace Parity.Hosted.Tests;

/// <summary>Throwaway: selects an item of a drop-down list many times.</summary>
public sealed class OpenListStress(ITestOutputHelper output)
{
    [Fact]
    public void Repeat()
    {
        int failed = 0;
        int reopened = 0;
        for (int round = 0; round < 250; round++)
        {
            int opened = 0;
            ComboBox combo = new() { Name = "lstGear", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Commlink", "Armor" }, Size = new Size(200, 120) };
            combo.DropDown += (_, _) => opened++;
            using FormHost host = new(form => form.Controls.Add(combo));
            try
            {
                host.Activate();
                host.Actions.SelectItem(host.Context, "lstGear", "Armor");
            }
            catch (Exception error)
            {
                failed++;
                output.WriteLine($"round {round}: {error.Message}");
            }

            reopened += opened > 1 ? 1 : 0;
        }

        output.WriteLine($"failed {failed}, reopened {reopened}");
        Assert.Fail($"failed {failed}, reopened {reopened}");
    }
}
