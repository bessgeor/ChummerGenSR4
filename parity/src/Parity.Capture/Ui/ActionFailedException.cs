namespace Parity.Capture.Ui;

/// <summary>An action failed for a known <see cref="ActionFailureKind"/>; the message says what happened.</summary>
internal sealed class ActionFailedException(ActionFailureKind kind, string message, Exception? inner = null)
    : InvalidOperationException(message, inner)
{
    public ActionFailureKind Kind { get; } = kind;
}
