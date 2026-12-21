using System.Diagnostics;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// The edit box of a control through its UI Automation value pattern; the keyboard leaves it. A rich edit box reports its
/// text with the paragraph mark that ends every rich edit document, which is not part of the value.
/// </summary>
internal sealed class UiaValueBox(
    AutomationElement control,
    AutomationElement edit,
    ValuePattern pattern,
    KeyboardInput keyboard,
    string name) : IValueBox
{
    private readonly bool _richEdit = edit.Current.ClassName.Contains("RichEdit", StringComparison.OrdinalIgnoreCase);

    public string Value
    {
        get
        {
            string value = pattern.Current.Value;
            return _richEdit && value.EndsWith('\r') ? value[..^1] : value;
        }
    }

    public void Focus() => control.SetFocus();

    public void Set(string value) => pattern.SetValue(value);

    public void LeaveWithTab()
    {
        keyboard.Press(NativeMethods.VkTab);
        Stopwatch timer = Stopwatch.StartNew();
        while (edit.Current.HasKeyboardFocus)
        {
            if (timer.Elapsed >= ControlFinder.Timeout)
            {
                throw new TimeoutException($"'{name}' still has the keyboard focus {ControlFinder.Timeout.TotalSeconds:0} s after Tab.");
            }

            Thread.Sleep(50);
        }
    }
}
