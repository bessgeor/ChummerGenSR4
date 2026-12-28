namespace Parity.Cases;

/// <summary>
/// Opens the context menu of a control (of a tree view's selected node) and invokes nothing, so that the next capture
/// shows the menu.
/// </summary>
public sealed record ShowContextMenuAction(string Control) : ParityAction
{
    public override string Describe() => $"contextMenu:{Control}";
}
