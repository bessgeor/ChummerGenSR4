namespace Parity.Cases;

/// <summary>Presses the button with this role of the standard message box that is the active window.</summary>
public sealed record AnswerMessageBoxAction(MessageBoxButtonRole Button) : ParityAction
{
    public override string Describe() => $"answerMessageBox:{Button}";
}
