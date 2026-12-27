using Parity.Capture.Run;
using Parity.Cases;

namespace Parity.Capture.Staging;

/// <summary>
/// Builds the run folder: each app gets its executable plus copies of the files and
/// folders the app reads beside the canonical one and of the settings files fixtures name, then the optional overlay; the fixtures are copied too, once per side for a
/// case that acts on the character, so neither side opens what the other saved. The canonical executable is only read.
/// </summary>
internal sealed class RunStager(FileHasher hasher, CanonicalExecutableGuard guard, SettingsOverlayApplier overlayApplier)
{
    /// <summary>The settings files a fixture can name, beside the canonical ones; both apps get them.</summary>
    public static readonly string FixtureSettings = Path.Combine("parity", "fixtures", "settings");

    public StagedRun Stage(
        RunLayout layout,
        string repositoryRoot,
        OriginalApp original,
        string candidateExecutable,
        string? overlayDirectory,
        IReadOnlyList<ParityCase> cases)
    {
        string canonicalSource = Path.GetDirectoryName(original.Executable)!;
        if (!File.Exists(candidateExecutable))
        {
            throw new SetupException($"The candidate executable does not exist: {candidateExecutable} (run npm run build:candidate).");
        }

        if (overlayDirectory is not null)
        {
            UncommittableLocation.Ensure(repositoryRoot, overlayDirectory, "settings overlay");
        }

        string canonicalStaged = Path.Combine(layout.CanonicalApp, Path.GetFileName(original.Executable));
        Directory.CreateDirectory(layout.CanonicalApp);
        File.Copy(original.Executable, canonicalStaged);
        CopySupport(canonicalSource, original.SupportFiles, layout.CanonicalApp);
        CopyFixtureSettings(repositoryRoot, layout.CanonicalApp);

        Directory.CreateDirectory(layout.CandidateApp);
        foreach (string file in Directory.EnumerateFiles(Path.GetDirectoryName(candidateExecutable)!))
        {
            File.Copy(file, Path.Combine(layout.CandidateApp, Path.GetFileName(file)));
        }

        CopySupport(canonicalSource, original.SupportFiles, layout.CandidateApp);
        CopyFixtureSettings(repositoryRoot, layout.CandidateApp);
        string candidateStaged = Path.Combine(layout.CandidateApp, Path.GetFileName(candidateExecutable));

        IReadOnlyList<OverlayFileRecord>? overlay = null;
        if (overlayDirectory is not null)
        {
            overlay = overlayApplier.Apply(overlayDirectory, layout.CanonicalApp);
            IReadOnlyList<OverlayFileRecord> candidateOverlay = overlayApplier.Apply(overlayDirectory, layout.CandidateApp);
            if (!overlay.Select(file => (file.RelativePath, file.Sha256)).SequenceEqual(candidateOverlay.Select(file => (file.RelativePath, file.Sha256))))
            {
                throw new SetupException("The settings overlay changed while it was being applied.");
            }
        }

        // Hashed after the overlay, so the hashes describe the executables that actually run.
        string canonicalHash = guard.Verify(canonicalStaged, original.Sha256, "staged canonical executable");
        string candidateHash = hasher.Sha256(candidateStaged);

        Dictionary<string, CharacterCopy> copies = new(StringComparer.Ordinal);
        foreach (ParityCase parityCase in cases)
        {
            // One folder per case: two fixtures may share a file name.
            copies.Add(parityCase.Name, parityCase.Acts
                ? new CharacterCopy(
                    CopyFixture(parityCase, layout.CharacterCopy(parityCase.Name, RunLayout.CanonicalSide, parityCase.CharacterFile)),
                    CopyFixture(parityCase, layout.CharacterCopy(parityCase.Name, RunLayout.CandidateSide, parityCase.CharacterFile)))
                : new CharacterCopy(
                    CopyFixture(parityCase, layout.CharacterCopy(parityCase.Name, parityCase.CharacterFile)),
                    layout.CharacterCopy(parityCase.Name, parityCase.CharacterFile)));
        }

        return new StagedRun(canonicalStaged, canonicalHash, candidateStaged, candidateHash, overlay, copies);
    }

    private static string CopyFixture(ParityCase parityCase, string copy)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(copy)!);
        File.Copy(parityCase.CharacterPath, copy);
        return copy;
    }

    private static void CopySupport(string canonicalSource, IReadOnlyList<string> names, string appDirectory)
    {
        foreach (string name in names)
        {
            string source = Path.Combine(canonicalSource, name);
            string target = Path.Combine(appDirectory, name);
            if (Directory.Exists(source))
            {
                CopyTree(source, target);
            }
            else if (File.Exists(source))
            {
                File.Copy(source, target, overwrite: true);
            }
            else
            {
                throw new SetupException($"The canonical file or folder is missing: {source}");
            }
        }
    }

    /// <summary>Adds the settings files of the fixtures; one never replaces a canonical settings file.</summary>
    private static void CopyFixtureSettings(string repositoryRoot, string appDirectory)
    {
        string source = Path.Combine(repositoryRoot, FixtureSettings);
        if (!Directory.Exists(source))
        {
            return;
        }

        foreach (string file in Directory.EnumerateFiles(source, "*.xml"))
        {
            string target = Path.Combine(appDirectory, "settings", Path.GetFileName(file));
            if (File.Exists(target))
            {
                throw new SetupException($"The fixture settings file has the name of a canonical one: {file}");
            }

            File.Copy(file, target);
        }
    }

    private static void CopyTree(string source, string target)
    {
        Directory.CreateDirectory(target);
        foreach (string directory in Directory.EnumerateDirectories(source, "*", SearchOption.AllDirectories))
        {
            Directory.CreateDirectory(Path.Combine(target, Path.GetRelativePath(source, directory)));
        }

        foreach (string file in Directory.EnumerateFiles(source, "*", SearchOption.AllDirectories))
        {
            File.Copy(file, Path.Combine(target, Path.GetRelativePath(source, file)), overwrite: true);
        }
    }
}
