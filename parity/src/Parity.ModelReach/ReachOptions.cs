namespace Parity.ModelReach;

/// <summary>The app's folder, the library in it to instrument, and where to list its methods.</summary>
internal sealed record ReachOptions(string App, string Library, string Output)
{
    public const string Usage =
        "Usage: Parity.ModelReach --app <folder> --library <file name> --output <file>";

    public static ReachOptions Parse(IReadOnlyList<string> args)
    {
        string? app = null;
        string? library = null;
        string? output = null;
        for (int index = 0; index < args.Count; index += 2)
        {
            if (index + 1 >= args.Count
                || args[index + 1].StartsWith("--", StringComparison.Ordinal))
            {
                throw new ReachException($"Option '{args[index]}' needs a value. {Usage}");
            }

            string value = args[index + 1];
            switch (args[index])
            {
                case "--app": app = value; break;
                case "--library": library = value; break;
                case "--output": output = value; break;
                default: throw new ReachException($"Unknown option '{args[index]}'. {Usage}");
            }
        }

        if (app is null || library is null || output is null)
        {
            throw new ReachException($"--app, --library and --output are required. {Usage}");
        }

        return new ReachOptions(Path.GetFullPath(app), library, Path.GetFullPath(output));
    }
}
