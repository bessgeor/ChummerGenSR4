using System.Text.RegularExpressions;

namespace Parity.Tests;

public sealed class PinnedHashTests
{
    [Theory]
    [InlineData("AGENTS.md")]
    [InlineData("parity/scripts/build-candidate.mjs")]
    public void Every_copy_of_the_pinned_hash_is_the_same(string file)
    {
        string text = File.ReadAllText(Path.Combine(RepositoryPaths.Root, file));

        Assert.Equal(
            [AppUnderTest.Original.Sha256],
            Regex.Matches(text, "\\b[0-9a-f]{64}\\b").Select(match => match.Value).Distinct());
    }
}
