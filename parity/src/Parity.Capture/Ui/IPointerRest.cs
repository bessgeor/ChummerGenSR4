namespace Parity.Capture.Ui;

/// <summary>Waits for whoever moved the mouse to stop.</summary>
internal interface IPointerRest
{
    /// <summary>Returns once the pointer has not moved for a while, or after a bounded wait.</summary>
    void Wait();
}
