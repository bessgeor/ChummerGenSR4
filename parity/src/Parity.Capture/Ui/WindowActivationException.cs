namespace Parity.Capture.Ui;

/// <summary>
/// The app's window could not be brought to the foreground; the message starts with <c>window-activation</c>.
/// <paramref name="causedByApp"/> tells whether the app caused that itself (see <see cref="WindowActivator.IsCausedByApp"/>).
/// </summary>
internal sealed class WindowActivationException(string message, bool causedByApp)
    : InvalidOperationException($"window-activation: {message}")
{
    public bool CausedByApp { get; } = causedByApp;
}
