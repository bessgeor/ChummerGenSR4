namespace Parity.Tests;

/// <summary>Locates the harness's repository from the test output folder, and the project it works on.</summary>
internal static class RepositoryPaths
{
    public static string Root { get; } = FindRoot();

    /// <summary>The project's folder, as the workflow finds it: the harness's own unless the variable names one.</summary>
    public static string Project { get; } =
        Environment.GetEnvironmentVariable("HARNESS_PROJECT") is { Length: > 0 } named ? Path.GetFullPath(named) : Root;

    public static string Contracts => Path.Combine(Root, "contracts");

    public static string CaseFile => Path.Combine(Project, "parity", "cases", "characters.json");

    public static string RichScenarioFile => Path.Combine(Project, "parity", "cases", "rich-scenarios.json");

    public static string Fixtures => Path.Combine(Project, "parity", "fixtures", "characters");

    private static string FindRoot()
    {
        for (DirectoryInfo? directory = new(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        {
            if (Directory.Exists(Path.Combine(directory.FullName, "contracts", "schemas"))
                && Directory.Exists(Path.Combine(directory.FullName, "parity")))
            {
                return directory.FullName;
            }
        }

        throw new DirectoryNotFoundException($"No repository root above {AppContext.BaseDirectory}.");
    }
}
