namespace Parity.Cases;

/// <summary>
/// Rests the mouse pointer on a control of the active window, for a tree view on its selected node, until its tooltip
/// shows, so that the next capture shows the tooltip.
/// </summary>
public sealed record HoverAction(string Control) : ParityAction
{
    public override string Describe() => $"hover:{Control}";
}
