using System.Text.Json;
using Parity.Capture.Cache;
using Parity.Capture.Run;

namespace Parity.Tests;

/// <summary>What <c>workflow/adapter.json</c> says of the app under test, as the workflow passes it to the runner.</summary>
internal static class AppUnderTest
{
    private static readonly JsonElement Adapter = Read();

    public static string FileName { get; } = Adapter.GetProperty("executable").GetString()!;

    public static OriginalApp Original { get; } = new(
        Path.Combine(RepositoryPaths.Root, Adapter.GetProperty("originalFolder").GetString()!, FileName),
        Adapter.GetProperty("originalSha256").GetString()!,
        Names(Adapter.GetProperty("supportFiles")));

    public static AppRegistryOptions Registry { get; } = new(
        Adapter.GetProperty("registryOptions").GetProperty("key").GetString()!,
        Names(Adapter.GetProperty("registryOptions").GetProperty("ignored")));

    /// <summary>The runner's options that say what the app is.</summary>
    public static IReadOnlyList<string> Options { get; } =
    [
        "--canonical-exe", Original.Executable,
        "--canonical-sha256", Original.Sha256,
        "--support-files", string.Join(',', Original.SupportFiles),
        "--app-registry-key", Registry.Key,
        "--app-registry-ignored", string.Join(',', Registry.NotOptions),
    ];

    private static string[] Names(JsonElement list) => [.. list.EnumerateArray().Select(name => name.GetString()!)];

    private static JsonElement Read()
    {
        using JsonDocument document = JsonDocument.Parse(File.ReadAllText(Path.Combine(RepositoryPaths.Root, "workflow", "adapter.json")));
        return document.RootElement.Clone();
    }
}
