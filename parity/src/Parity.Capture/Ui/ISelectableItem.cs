namespace Parity.Capture.Ui;

/// <summary>An item of a list, drop-down or tree; disposing it closes a drop-down that was opened to find it.</summary>
internal interface ISelectableItem : IDisposable
{
    bool IsSelected { get; }

    void Select();
}
