using System.Text.Json;

namespace Parity.ModelClosure;

/// <summary>
/// Checks that nothing a type of the app reaches uses a forbidden namespace. Exit status: 0 nothing does, 1 the
/// report lists what does, 3 the check could not run.
/// </summary>
internal static class Program
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static int Main(string[] args)
    {
        try
        {
            ClosureOptions options = ClosureOptions.Parse(args);
            using ClosureWalker walker = new(options.Assembly, options.Forbidden, options.Allowed);
            ClosureReport report = walker.Walk(options.Root);
            if (options.Output is not null)
            {
                File.WriteAllText(options.Output, JsonSerializer.Serialize(report, Json) + "\n");
            }

            Console.WriteLine(
                $"{report.Root}: {report.Types.Count} types reached, {report.Findings.Count} forbidden uses, "
                + $"{report.TargetFramework}");
            return report.Findings.Count == 0 ? 0 : 1;
        }
        catch (Exception error) when (error is ClosureException or IOException or BadImageFormatException
            or UnauthorizedAccessException)
        {
            Console.Error.WriteLine($"Setup error: {error.Message}");
            return 3;
        }
    }
}
