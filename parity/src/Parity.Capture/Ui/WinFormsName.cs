using System.Text;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// The name of a WinForms control, asked of its window with the message every WinForms control answers. On .NET Framework,
/// which the app runs on, a control in a container answers with its site's name instead of its <c>Name</c>, so a menu a
/// designer creates in one has none. A later .NET may answer with the <c>Name</c>.
/// </summary>
internal static class WinFormsName
{
    private const int Characters = 256;
    private const uint TimeoutMilliseconds = 5000;

    /// <summary>The name, or an empty one when the control has none or the window does not answer.</summary>
    public static string Of(IntPtr window)
    {
        int message = NativeMethods.RegisterWindowMessage("WM_GETCONTROLNAME");
        using AppMemory memory = new(window, Characters * sizeof(char));
        // The answer is the number of characters written, the closing zero among them.
        bool answered = NativeMethods.SendMessageTimeout(
            window, message, Characters, memory.Address, NativeMethods.SmtoNormal, TimeoutMilliseconds, out IntPtr written) != IntPtr.Zero;
        return answered && written > 1 ? Encoding.Unicode.GetString(memory.Read(0, ((int)written - 1) * sizeof(char))) : string.Empty;
    }
}
