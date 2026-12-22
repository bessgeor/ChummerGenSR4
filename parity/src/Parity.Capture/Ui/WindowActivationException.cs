namespace Parity.Capture.Ui;

/// <summary>
/// The app's window could not be brought to the foreground; the message starts with <c>window-activation</c>.
/// <paramref name="heldByApp"/> tells whether a window of the app itself held it.
/// </summary>
internal sealed class WindowActivationException(string message, bool heldByApp)
    : InvalidOperationException($"window-activation: {message}")
{
    public bool HeldByApp { get; } = heldByApp;
}
