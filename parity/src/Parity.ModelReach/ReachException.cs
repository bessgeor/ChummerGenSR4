namespace Parity.ModelReach;

/// <summary>Why a library cannot be instrumented.</summary>
internal sealed class ReachException(string message) : Exception(message);
