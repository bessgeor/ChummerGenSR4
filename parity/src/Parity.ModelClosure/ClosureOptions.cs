namespace Parity.ModelClosure;

/// <summary>
/// What to check: the assembly and root type the walk starts from, what it must not reach, and the model's types the app
/// may stand behind.
/// </summary>
internal sealed record ClosureOptions(
    string Assembly,
    string Root,
    IReadOnlyList<string> Forbidden,
    IReadOnlyList<string> Allowed,
    string? Output)
{
    public const string Usage =
        "Usage: Parity.ModelClosure --assembly <file> --root <type> --forbid <namespace>... [--allow <type>...] "
        + "[--output <file>]";

    public static ClosureOptions Parse(IReadOnlyList<string> args)
    {
        string? assembly = null;
        string? root = null;
        string? output = null;
        List<string> forbidden = [];
        List<string> allowed = [];
        for (int index = 0; index < args.Count; index += 2)
        {
            if (index + 1 >= args.Count || args[index + 1].StartsWith("--", StringComparison.Ordinal))
            {
                throw new ClosureException($"Option '{args[index]}' needs a value. {Usage}");
            }

            string value = args[index + 1];
            switch (args[index])
            {
                case "--assembly": assembly = value; break;
                case "--root": root = value; break;
                case "--forbid": forbidden.Add(value); break;
                case "--allow": allowed.Add(value); break;
                case "--output": output = value; break;
                default: throw new ClosureException($"Unknown option '{args[index]}'. {Usage}");
            }
        }

        if (assembly is null || root is null || forbidden.Count == 0)
        {
            throw new ClosureException($"--assembly, --root and --forbid are required. {Usage}");
        }

        return new ClosureOptions(Path.GetFullPath(assembly), root, forbidden, allowed, output);
    }
}
