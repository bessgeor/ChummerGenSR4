namespace Parity.Cases;

/// <summary>One character fixture with the expanded actions to run on it.</summary>
public sealed record ParityCase(
    string Name,
    string CharacterFile,
    string CharacterPath,
    CharacterMode Mode,
    IReadOnlyList<ParityAction> Actions)
{
    /// <summary>
    /// Whether the case acts on the app (edits, clicks, selects, shows a context menu or invokes an item of one, answers a
    /// message box or saves), so that it may change the character and each side needs its own copy of the fixture.
    /// </summary>
    public bool Acts => Actions.Any(action => action is SetValueAction or ClickAction or SelectItemAction or ContextMenuAction
        or ShowContextMenuAction or AnswerMessageBoxAction or SaveReloadAction);
}
