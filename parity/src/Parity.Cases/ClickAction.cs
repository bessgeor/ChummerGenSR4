namespace Parity.Cases;

/// <summary>Presses a button, toggles a check box or selects a radio button of the active window.</summary>
public sealed record ClickAction(string Control) : ParityAction
{
    public override string Describe() => $"click:{Control}";
}
