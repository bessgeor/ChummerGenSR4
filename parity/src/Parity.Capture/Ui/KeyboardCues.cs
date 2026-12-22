using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Hides the focus rectangles and underlined access keys of a window. Windows decides when it creates a window whether
/// the window shows them, from whether the last input was a key, so without this they are in one capture and missing in
/// another whatever the app does.
/// </summary>
internal sealed class KeyboardCues
{
    private const int UisSet = 1;
    private const int UisfHideFocus = 1;
    private const int UisfHideAccelerators = 2;

    /// <summary>
    /// Hides them in the window and in every window inside it. A window that showed them is painted anew as a whole,
    /// since a button does not erase the focus rectangle it has drawn.
    /// </summary>
    public void Hide(IntPtr window)
    {
        const int Hidden = UisfHideFocus | UisfHideAccelerators;
        if (((int)NativeMethods.SendMessage(window, NativeMethods.WmQueryUiState, IntPtr.Zero, IntPtr.Zero) & Hidden) == Hidden)
        {
            return;
        }

        NativeMethods.SendMessage(window, NativeMethods.WmUpdateUiState, new IntPtr((Hidden << 16) | UisSet), IntPtr.Zero);
        NativeMethods.RedrawWindow(
            window, IntPtr.Zero, IntPtr.Zero, NativeMethods.RdwInvalidate | NativeMethods.RdwErase | NativeMethods.RdwAllChildren | NativeMethods.RdwUpdateNow);
    }
}
