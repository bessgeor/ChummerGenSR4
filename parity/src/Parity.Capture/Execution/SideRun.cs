namespace Parity.Capture.Execution;

/// <summary>
/// One side (canonical or candidate) of a case: an outcome for every action, the captures it wrote
/// (capture name to PNG path), and the error that stopped it, if any.
/// </summary>
internal sealed record SideRun(
    string Side,
    IReadOnlyList<ActionRecord> Actions,
    IReadOnlyDictionary<string, string> Captures,
    string? Failure,
    TimeSpan Duration)
{
    /// <summary>Whether the side ran in this run or came from the canonical capture cache.</summary>
    public SideOrigin Origin { get; init; } = SideOrigin.Live;

    /// <summary>Whether a moved mouse pointer stopped the side, which says nothing about the app.</summary>
    public bool PointerMoved { get; init; }

    /// <summary>The failures of the earlier runs of the side that the pointer stopped, oldest first; this run is the repeat after them.</summary>
    public IReadOnlyList<string> Interruptions { get; init; } = [];

    public bool Failed => Failure is not null;

    /// <summary>The outcome of the capture action with this name.</summary>
    public OutcomeKind CaptureOutcome(string captureName) =>
        Actions.Single(action => action.Action == $"capture:{captureName}").Outcome;
}
