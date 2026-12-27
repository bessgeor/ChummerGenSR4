using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Windows.Automation;
using System.Windows.Forms;
using Parity.Capture.Interop;
using Parity.Capture.Ui;

namespace Parity.Hosted.Tests;

/// <summary>Throwaway: opens a drop-down list many times and tells what it looks like when its item does not show.</summary>
public sealed class OpenListStress(ITestOutputHelper output)
{
    [Fact]
    public void Repeat()
    {
        int misses = 0;
        int late = 0;
        for (int round = 0; round < 250; round++)
        {
            StringBuilder log = new();
            Stopwatch clock = Stopwatch.StartNew();
            void Note(string text)
            {
                lock (log)
                {
                    log.AppendLine($"  {clock.ElapsedMilliseconds,5} {text}");
                }
            }

            ComboBox combo = new() { Name = "lstGear", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Commlink", "Armor" }, Size = new Size(200, 120) };
            combo.DropDown += (_, _) => Note("DropDown");
            combo.DropDownClosed += (_, _) => Note("DropDownClosed " + string.Join(" < ", new StackTrace().ToString().Split("\n").Select(line => line.Trim()).Take(16)));
            combo.GotFocus += (_, _) => Note("GotFocus");
            combo.LostFocus += (_, _) => Note("LostFocus");
            using FormHost host = new(form =>
            {
                form.Activated += (_, _) => Note("Activated");
                form.Deactivate += (_, _) => Note("Deactivate");
                form.Controls.Add(combo);
            });
            AutomationElement element = new ControlFinder().Find(() => host.Handle, "lstGear");
            ExpandCollapsePattern pattern = (ExpandCollapsePattern)element.GetCurrentPattern(ExpandCollapsePattern.Pattern);
            Note("found " + State());
            pattern.Expand();
            Note("expanded " + State());
            string State() => $"{pattern.Current.ExpandCollapseState} dropped={host.Read<ComboBox, bool>("lstGear", c => c.DroppedDown)} own={host.Handle == GetForegroundWindow()} below=[{Below(element)}]";
            bool shown = false;
            int looks = 0;
            Stopwatch wait = Stopwatch.StartNew();
            while (!shown && wait.ElapsedMilliseconds < 1500)
            {
                shown = Item(element);
                looks++;
                if (!shown)
                {
                    Thread.Sleep(50);
                }
            }

            if (shown && looks == 1)
            {
                continue;
            }

            if (shown)
            {
                late++;
            }
            else
            {
                misses++;
                Note("missed " + State());
                AutomationElement again = new ControlFinder().Find(() => host.Handle, "lstGear");
                Note($"found anew: {Item(again)} [{Below(again)}]");
                pattern.Expand();
                Note($"expand again: {Item(element)} {State()}");
                Thread.Sleep(200);
                Note($"200 ms later: {Item(element)} {State()}");
                pattern.Collapse();
                pattern.Expand();
                Thread.Sleep(200);
                Note($"collapse, expand: {Item(element)} {State()}");
            }

            output.WriteLine($"round {round} shown={shown} looks={looks}\n{log}");
        }

        output.WriteLine($"misses {misses}, late {late}");
        Assert.Fail("done");
    }

    private static bool Item(AutomationElement element) =>
        element.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.NameProperty, "Armor")).Cast<AutomationElement>()
            .Any(found => found.TryGetCurrentPattern(SelectionItemPattern.Pattern, out _));

    private static string Below(AutomationElement element) => string.Join(
        ", ", element.FindAll(TreeScope.Descendants, Condition.TrueCondition).Cast<AutomationElement>().Select(found =>
            $"{found.Current.ControlType.ProgrammaticName}:{found.Current.Name}:{found.TryGetCurrentPattern(SelectionItemPattern.Pattern, out _)}"));

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
}
