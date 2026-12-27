namespace Parity.Capture.Staging;

/// <summary>Checks that a file is byte-identical to the canonical executable by the SHA-256 pinned for it.</summary>
internal sealed class CanonicalExecutableGuard(FileHasher hasher)
{
    /// <summary>Returns the file's hash, or throws <see cref="SetupException"/> when it is missing or differs.</summary>
    public string Verify(string path, string pinnedSha256, string description)
    {
        if (!File.Exists(path))
        {
            throw new SetupException($"The {description} does not exist: {path}");
        }

        string actual = hasher.Sha256(path);
        if (!string.Equals(actual, pinnedSha256, StringComparison.Ordinal))
        {
            throw new SetupException($"The {description} has SHA-256 {actual}, expected the canonical {pinnedSha256}: {path}");
        }

        return actual;
    }
}
