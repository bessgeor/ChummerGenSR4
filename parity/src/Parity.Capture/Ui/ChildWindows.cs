using System.Text;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>Finds the common controls inside a window.</summary>
internal static class ChildWindows
{
    /// <summary>
    /// The visible windows inside <paramref name="window"/> built on the system class <paramref name="systemClass"/>, whose
    /// name Windows Forms puts inside the name of its own.
    /// </summary>
    public static List<IntPtr> VisibleOf(IntPtr window, string systemClass)
    {
        List<IntPtr> found = [];
        NativeMethods.EnumChildWindows(
            window,
            (child, _) =>
            {
                if (NativeMethods.IsWindowVisible(child) && ClassName(child).Contains(systemClass, StringComparison.OrdinalIgnoreCase))
                {
                    found.Add(child);
                }

                return true;
            },
            IntPtr.Zero);
        return found;
    }

    private static string ClassName(IntPtr window)
    {
        StringBuilder className = new(256);
        NativeMethods.GetClassName(window, className, className.Capacity);
        return className.ToString();
    }
}
