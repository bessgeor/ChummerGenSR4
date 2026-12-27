namespace Parity.Capture.Run;

/// <summary>The app that says what is right: its executable, which no run may change, and what it reads beside it.</summary>
/// <param name="Executable">The path of the executable.</param>
/// <param name="Sha256">The SHA-256 the executable must have, in lower case.</param>
/// <param name="SupportFiles">The names of the files and folders beside the executable that both apps get copies of.</param>
internal sealed record OriginalApp(string Executable, string Sha256, IReadOnlyList<string> SupportFiles);
