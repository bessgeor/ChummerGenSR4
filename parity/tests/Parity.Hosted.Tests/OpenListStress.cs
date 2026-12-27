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
        for (int round = 0; round < 450; round++)
        {
            int opened = 0;
            ComboBox combo = new() { Name = "lstGear", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Commlink", "Armor" }, Size = new Size(200, 120) };
            System.Collections.Concurrent.ConcurrentQueue<string> log = new();
            System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
            void Note(string text) => log.Enqueue($"{clock.ElapsedMilliseconds}:{text}");
            combo.DropDown += (_, _) =>
            {
                opened++;
                Note("DropDown");
            };
            combo.DropDownClosed += (_, _) => Note($"DropDownClosed index={combo.SelectedIndex}");
            combo.SelectedIndexChanged += (_, _) => Note($"SelectedIndexChanged index={combo.SelectedIndex}");
            combo.SelectionChangeCommitted += (_, _) => Note($"Committed index={combo.SelectedIndex}");
            combo.LostFocus += (_, _) => Note("LostFocus");
            combo.GotFocus += (_, _) => Note("GotFocus");
            using FormHost host = new(form => form.Controls.Add(combo));
            try
            {
                host.Activate();
                host.Actions.SelectItem(host.Context, "lstGear", "Armor");
            }
            catch (Exception error)
            {
                failed++;
                Note($"failed index={host.Read<ComboBox, int>("lstGear", c => c.SelectedIndex)}");
                Thread.Sleep(500);
                Note($"later index={host.Read<ComboBox, int>("lstGear", c => c.SelectedIndex)}");
                output.WriteLine($"round {round}: {error.ToString().Replace("\r\n", " < ")}\nround {round}: {string.Join(" | ", log)}");
            }

            reopened += opened > 1 ? 1 : 0;
        }

        output.WriteLine($"failed {failed}, reopened {reopened}");
        Assert.Fail($"failed {failed}, reopened {reopened}");
    }
}
