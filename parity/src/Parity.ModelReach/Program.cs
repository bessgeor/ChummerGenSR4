using System.Text.Json;

namespace Parity.ModelReach;

/// <summary>
/// Changes a copy of the built app so that it notes which methods of one of its libraries it runs.
/// Exit status: 0 the copy is ready, 3 it could not be changed.
/// </summary>
internal static class Program
{
    private const string ProbeFile = "Parity.ReachProbe.dll";

    private static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static int Main(string[] args)
    {
        try
        {
            ReachOptions options = ReachOptions.Parse(args);
            string probe = Path.Combine(AppContext.BaseDirectory, ProbeFile);
            string library = Path.Combine(options.App, options.Library);
            MethodList methods = Instrumenter.Instrument(library, probe);
            File.Copy(probe, Path.Combine(options.App, ProbeFile), overwrite: true);
            File.WriteAllText(options.Output, JsonSerializer.Serialize(methods, Json) + "\n");
            Console.WriteLine($"{options.Library}: {methods.Methods.Count} methods note their runs");
            return 0;
        }
        catch (Exception error) when (error is ReachException or IOException
            or BadImageFormatException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine($"Setup error: {error.Message}");
            return 3;
        }
    }
}
