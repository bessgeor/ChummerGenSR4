using System.Text.Json;

namespace Parity.MethodChanges;

/// <summary>
/// Lists the methods of an app and its libraries that are new or changed against an earlier build.
/// Exit status: 0 the list is written, 3 it could not be made.
/// </summary>
internal static class Program
{
    private const string Usage =
        "Usage: Parity.MethodChanges <folder before> <folder after> <file for the list> <file>...";

    private static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static int Main(string[] args)
    {
        if (args is not [string before, string after, string output, .. string[] files]
            || files.Length == 0)
        {
            Console.Error.WriteLine($"Setup error: {Usage}");
            return 3;
        }

        try
        {
            List<ChangedMethod> methods = Changes.Between(
                files.Select(file => Path.Combine(before, file)).Where(File.Exists),
                files.Select(file => Path.Combine(after, file)));
            var list = new { SchemaVersion = 1, Methods = methods };
            File.WriteAllText(output, JsonSerializer.Serialize(list, Json) + "\n");
            Console.WriteLine($"{methods.Count} methods are new or changed");
            return 0;
        }
        catch (Exception error) when (error is IOException or BadImageFormatException
            or UnauthorizedAccessException)
        {
            Console.Error.WriteLine($"Setup error: {error.Message}");
            return 3;
        }
    }
}
