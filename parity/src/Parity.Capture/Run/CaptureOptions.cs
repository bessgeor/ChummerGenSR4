using Parity.Capture.Cache;

namespace Parity.Capture.Run;

/// <summary>
/// Command-line options; relative paths resolve against the repository root. The app under test has no
/// defaults: a run without its executable, hash or registry key is a setup error.
/// </summary>
internal sealed record CaptureOptions
{
    /// <summary>
    /// No pixel may differ. A share of the window hides more the larger the window is: with 0.00004, one changed character
    /// of a full screen passed. What differs without a change of the app is made equal before the capture instead.
    /// </summary>
    public const double DefaultThreshold = 0;

    public string RepositoryRoot { get; init; } = Directory.GetCurrentDirectory();

    public string CaseFile { get; init; } = Path.Combine("parity", "cases", "characters.json");

    public string? CanonicalExecutable { get; init; }

    /// <summary>The SHA-256 the canonical executable must have.</summary>
    public string? CanonicalSha256 { get; init; }

    /// <summary>The files and folders beside the canonical executable that both staged apps get.</summary>
    public IReadOnlyList<string> SupportFiles { get; init; } = [];

    /// <summary>The key under the current user that holds the app's options.</summary>
    public string? AppRegistryKey { get; init; }

    /// <summary>How the names of the values under that key start that are no options.</summary>
    public IReadOnlyList<string> AppRegistryIgnored { get; init; } = [];

    /// <summary>Null is the file name of the canonical executable in <c>out/candidate/bin/</c>.</summary>
    public string? CandidateExecutable { get; init; }

    public string RunsDirectory { get; init; } = Path.Combine("out", "runs");

    /// <summary>A file that receives the run folder's full path once the folder exists, so a caller can find the run.</summary>
    public string? RunFolderFile { get; init; }

    /// <summary>A file that receives the SHA-256 of the environment the cache keys on; the run then ends without running a case.</summary>
    public string? EnvironmentFingerprintFile { get; init; }

    public string? SettingsOverlay { get; init; }

    /// <summary>Folder of the canonical capture cache; null runs every canonical side live and caches nothing.</summary>
    public string? CanonicalCache { get; init; }

    public double Threshold { get; init; } = DefaultThreshold;

    /// <summary>Case names or character file names (with or without extension); empty selects every case.</summary>
    public IReadOnlyList<string> Cases { get; init; } = [];

    /// <summary>Capture names to write; empty selects every capture. Every action still runs.</summary>
    public IReadOnlyList<string> Captures { get; init; } = [];

    /// <summary>Record the candidate side's UI tree after each capture.</summary>
    public bool UiTree { get; init; }

    public bool Help { get; init; }

    /// <summary>The canonical app; throws <see cref="ArgumentException"/> when an option that says what it is was not given.</summary>
    public OriginalApp Original() => new(
        Resolve(Required(CanonicalExecutable, "--canonical-exe")),
        Required(CanonicalSha256, "--canonical-sha256"),
        SupportFiles);

    public string Candidate() =>
        CandidateExecutable ?? Path.Combine("out", "candidate", "bin", Path.GetFileName(Required(CanonicalExecutable, "--canonical-exe")));

    /// <summary>Where the app's options are; throws <see cref="ArgumentException"/> when the key was not given.</summary>
    public AppRegistryOptions Registry() => new(Required(AppRegistryKey, "--app-registry-key"), AppRegistryIgnored);

    private static string Required(string? value, string option) =>
        value ?? throw new ArgumentException($"{option} is missing; it says what the app under test is.");

    public string Resolve(string path) => Path.GetFullPath(Path.Combine(RepositoryRoot, path));
}
