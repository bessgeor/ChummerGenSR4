using System.Text;
using System.Windows.Automation;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>A context menu through its UI Automation menu items; Escape closes it.</summary>
internal sealed class UiaContextMenu : IContextMenu
{
    private readonly AutomationElement _menu;
    private readonly IntPtr _window;
    private readonly KeyboardInput _keyboard;
    private readonly WindowGeometry _geometry = new();
    private readonly StillPicture _still = new(TimeProvider.System);

    public UiaContextMenu(AutomationElement menu, KeyboardInput keyboard)
    {
        _menu = menu;
        _window = new IntPtr(menu.Current.NativeWindowHandle);
        _keyboard = keyboard;
        Entries = menu.FindAll(
                TreeScope.Descendants,
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem))
            .Cast<AutomationElement>()
            .Select(Entry)
            .ToList();
    }

    public IReadOnlyList<MenuEntry> Entries { get; }

    /// <summary>
    /// The picture is taken once two in a row are the same, as the menu may still be painting when it opens. A WinForms
    /// menu has the name its window answers with as automation ID, which is empty for one created in a container; another
    /// menu keeps the automation ID UI Automation reports.
    /// </summary>
    public ShownMenu Read()
    {
        List<ShownMenuItem> items = Win32HoverWindows.KeepingPixels(
            () => TopItems(_menu).Where(item => !item.Current.IsOffscreen).Select(Item).ToList());
        StringBuilder className = new(256);
        NativeMethods.GetClassName(_window, className, className.Capacity);
        bool winForms = className.ToString().StartsWith("WindowsForms10.", StringComparison.Ordinal);
        string automationId = winForms ? WinFormsName.Of(_window) : _menu.Current.AutomationId ?? string.Empty;
        Rectangle bounds = _geometry.GetWindowRectangle(_window);
        _still.Wait(() => Win32HoverWindows.Printed(_geometry, _window), Thread.Sleep);
        return new ShownMenu(automationId, className.ToString(), bounds, items, Win32HoverWindows.Printed(_geometry, _window));
    }

    public void Close() => _keyboard.Press(NativeMethods.VkEscape);

    /// <summary>The key may still be on its way when the app answers again, so the window is watched for a while.</summary>
    public bool WaitUntilClosed() => SpinWait.SpinUntil(() => !NativeMethods.IsWindowVisible(_window), TimeSpan.FromSeconds(2));

    /// <summary>The menu's own items, not those of a submenu under one of them.</summary>
    private static IEnumerable<AutomationElement> TopItems(AutomationElement element)
    {
        TreeWalker walker = TreeWalker.ControlViewWalker;
        for (AutomationElement? child = walker.GetFirstChild(element); child is not null; child = walker.GetNextSibling(child))
        {
            if (child.Current.ControlType == ControlType.MenuItem)
            {
                yield return child;
                continue;
            }

            foreach (AutomationElement nested in TopItems(child))
            {
                yield return nested;
            }
        }
    }

    private static ShownMenuItem Item(AutomationElement item)
    {
        System.Windows.Rect area = item.Current.BoundingRectangle;
        Rectangle bounds = area.IsEmpty
            ? Rectangle.Empty
            : new Rectangle((int)Math.Round(area.X), (int)Math.Round(area.Y), (int)Math.Round(area.Width), (int)Math.Round(area.Height));
        return new ShownMenuItem(ControlFinder.WithoutAccelerators(item.Current.Name), item.Current.IsEnabled, bounds);
    }

    private static MenuEntry Entry(AutomationElement item)
    {
        string name = ControlFinder.WithoutAccelerators(item.Current.Name);
        return new MenuEntry(name, item.TryGetCurrentPattern(InvokePattern.Pattern, out object? invoke) ? ((InvokePattern)invoke).Invoke : null);
    }
}
