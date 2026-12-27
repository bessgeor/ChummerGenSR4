namespace Parity.Capture.Cache;

/// <summary>Where the app keeps its own options, which decide what it draws, such as its language.</summary>
/// <param name="Key">The registry key under the current user.</param>
/// <param name="NotOptions">
/// How the names of the other values under the key start, such as recently used files the app rewrites on every run.
/// They stay out of the cache key.
/// </param>
internal sealed record AppRegistryOptions(string Key, IReadOnlyList<string> NotOptions)
{
    public bool IsOption(string name) =>
        !NotOptions.Any(start => name.StartsWith(start, StringComparison.OrdinalIgnoreCase));
}
