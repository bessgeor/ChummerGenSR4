namespace Parity.ModelClosure;

/// <summary>The check could not run: it says nothing about the model.</summary>
internal sealed class ClosureException(string message) : Exception(message);
