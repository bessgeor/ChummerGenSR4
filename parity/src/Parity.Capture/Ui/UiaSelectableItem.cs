using System.Windows.Automation;

namespace Parity.Capture.Ui;

/// <summary>
/// An item through its UI Automation selection item pattern. An item found in a drop-down opened for the search has
/// <paramref name="closeDropDown"/>: the drop-down is closed before the item is selected, since closing it afterwards
/// cancels the selection, and when the item is disposed unselected.
/// </summary>
internal sealed class UiaSelectableItem(SelectionItemPattern pattern, Action? closeDropDown = null) : ISelectableItem
{
    public bool IsSelected => pattern.Current.IsSelected;

    public void Select()
    {
        closeDropDown?.Invoke();
        pattern.Select();
    }

    public void Dispose() => closeDropDown?.Invoke();
}
