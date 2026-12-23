using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// The text of an edit box of several lines, which UI Automation shows as a document without a value that can be set. The
/// text is replaced as typing over all of it would, because an edit box of several lines does not tell the app of a text
/// set as a whole.
/// </summary>
internal sealed class MultilineText
{
    private readonly IntPtr _edit;

    private MultilineText(IntPtr edit) => _edit = edit;

    /// <summary>The text of <paramref name="element"/>; null when it is no edit box of several lines or takes no input.</summary>
    public static MultilineText? Of(AutomationElement element)
    {
        IntPtr handle = new(element.Current.NativeWindowHandle);
        return handle != IntPtr.Zero
            && element.Current.ControlType == ControlType.Document
            && element.Current.ClassName.Contains("EDIT", StringComparison.OrdinalIgnoreCase)
            && (NativeMethods.GetWindowLong(handle, NativeMethods.GwlStyle) & NativeMethods.EsReadOnly) == 0
                ? new MultilineText(handle)
                : null;
    }

    public string Read()
    {
        int length = (int)NativeMethods.SendMessage(_edit, NativeMethods.WmGetTextLength, IntPtr.Zero, IntPtr.Zero);
        StringBuilder text = new(length + 1);
        NativeMethods.SendMessage(_edit, NativeMethods.WmGetText, new IntPtr(text.Capacity), text);
        return text.ToString();
    }

    public void Replace(string text)
    {
        NativeMethods.SendMessage(_edit, NativeMethods.EmSetSel, IntPtr.Zero, new IntPtr(-1));
        NativeMethods.SendMessage(_edit, NativeMethods.EmReplaceSel, new IntPtr(1), text);
    }
}
