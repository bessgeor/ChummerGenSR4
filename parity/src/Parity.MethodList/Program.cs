using System.Text.Json;

namespace Parity.MethodList;

/// <summary>
/// Lists the methods of an app and its libraries. Exit status: 0 the list is written, 3 it could not
/// be made.
/// </summary>
internal static class Program
{
    private const string Usage = "Usage: Parity.MethodList <file for the list> <library or app>...";

    private static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static int Main(string[] args)
    {
        if (args is not [string output, .. string[] files] || files.Length == 0)
        {
            Console.Error.WriteLine($"Setup error: {Usage}");
            return 3;
        }

        try
        {
            List<ListedMethod> methods = [.. files.SelectMany(Methods.Of)];
            var list = new { SchemaVersion = 1, Methods = methods };
            File.WriteAllText(output, JsonSerializer.Serialize(list, Json) + "\n");
            Console.WriteLine($"{methods.Count} methods are listed");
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
