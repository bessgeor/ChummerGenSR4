using System.Reflection.Metadata;
using System.Text.RegularExpressions;

namespace Parity.ModelClosure;

/// <summary>
/// Walks from the root type through everything the types of the app's own assemblies name: base types,
/// interfaces, attributes, signatures, nested types and method bodies. An assembly beside the checked one is
/// walked too, so code moved into another library of the app stays in sight.
/// </summary>
internal sealed partial class ClosureWalker : IDisposable
{
    private readonly IReadOnlyList<string> _forbidden;
    private readonly Dictionary<string, ModelAssembly> _assemblies = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _framework = new(StringComparer.OrdinalIgnoreCase);
    private readonly ModelAssembly _start;

    public ClosureWalker(string assembly, IReadOnlyList<string> forbidden)
    {
        _forbidden = forbidden;
        _start = ModelAssembly.Open(assembly);
        _assemblies[_start.Name] = _start;
    }

    public ClosureReport Walk(string root)
    {
        if (!_start.TypesByName.TryGetValue(root, out TypeDefinitionHandle rootHandle))
        {
            throw new ClosureException($"{_start.Path} defines no type {root}.");
        }

        HashSet<Finding> findings = [];
        HashSet<TypeKey> reached = [];
        Queue<TypeKey> queue = new([new TypeKey(_start, rootHandle)]);
        while (queue.TryDequeue(out TypeKey? next))
        {
            if (reached.Add(next))
            {
                foreach (TypeKey other in new TypeVisit(next, this, findings).Run())
                {
                    queue.Enqueue(other);
                }
            }
        }

        string[] walked = [.. reached.Select(item => item.Assembly.Name).Distinct().Order(StringComparer.Ordinal)];
        return new ClosureReport(
            1,
            _start.Name,
            root,
            _forbidden,
            _start.TargetFramework(),
            walked,
            [.. reached.Select(item => item.Name).Order(StringComparer.Ordinal)],
            [.. findings.OrderBy(item => item.Type, StringComparer.Ordinal)
                .ThenBy(item => item.Member, StringComparer.Ordinal).ThenBy(item => item.Target, StringComparer.Ordinal)],
            Implementers(reached));
    }

    public bool IsForbidden(string typeName) =>
        _forbidden.Any(space => typeName.StartsWith(space + ".", StringComparison.Ordinal));

    /// <summary>Whether a string is markup written by hand or names a forbidden namespace for reflection.</summary>
    public bool IsForbiddenText(string text) =>
        Markup().IsMatch(text) || NamesForbidden(text);

    public bool NamesForbidden(string text) =>
        _forbidden.Any(space => text.Contains(space, StringComparison.Ordinal));

    /// <summary>The app's assembly of that name, opened from beside the checked one; null when there is none.</summary>
    public ModelAssembly? Find(string name)
    {
        if (_assemblies.TryGetValue(name, out ModelAssembly? known))
        {
            return known;
        }

        string folder = Path.GetDirectoryName(_start.Path)!;
        string? path = new[] { ".dll", ".exe" }.Select(end => Path.Combine(folder, name + end))
            .FirstOrDefault(File.Exists);
        if (path is null || _framework.Contains(name))
        {
            return null;
        }

        ModelAssembly assembly = ModelAssembly.Open(path);
        // The framework's own libraries are signed; one of the app's that only takes such a name is not.
        if (IsFramework(name) && assembly.IsSigned)
        {
            assembly.Dispose();
            _framework.Add(name);
            return null;
        }

        return _assemblies[name] = assembly;
    }

    public static bool IsFramework(string assembly) =>
        assembly is "mscorlib" or "netstandard" or "System" or "Microsoft.CSharp" or "WindowsBase"
        || assembly.StartsWith("System.", StringComparison.Ordinal)
        || assembly.StartsWith("Microsoft.Win32.", StringComparison.Ordinal);

    public void Dispose()
    {
        foreach (ModelAssembly assembly in _assemblies.Values)
        {
            assembly.Dispose();
        }
    }

    private List<Implementer> Implementers(HashSet<TypeKey> reached)
    {
        List<Implementer> found = [];
        // The app itself, which the model does not name, may implement the model's interfaces.
        foreach (ModelAssembly assembly in AppAssemblies())
        {
            foreach (TypeDefinitionHandle handle in assembly.Metadata.TypeDefinitions)
            {
                TypeKey type = new(assembly, handle);
                HashSet<Finding> own = [];
                TypeVisit visit = new(type, this, own);
                if (reached.Contains(type) || visit.Parents().FirstOrDefault(reached.Contains) is not { } parent)
                {
                    continue;
                }

                visit.Run();
                if (own.Count > 0)
                {
                    found.Add(new Implementer(assembly.Name, type.Name, parent.Name, own.Count));
                }
            }
        }

        return [.. found.OrderBy(item => item.Type, StringComparer.Ordinal)];
    }

    private List<ModelAssembly> AppAssemblies()
    {
        List<ModelAssembly> found = [];
        foreach (string path in Directory.EnumerateFiles(Path.GetDirectoryName(_start.Path)!).Order(StringComparer.Ordinal))
        {
            string name = Path.GetFileNameWithoutExtension(path);
            if (Path.GetExtension(path).ToLowerInvariant() is not (".dll" or ".exe"))
            {
                continue;
            }

            try
            {
                if (Find(name) is { } assembly && !found.Contains(assembly))
                {
                    found.Add(assembly);
                }
            }
            catch (ClosureException)
            {
                // A native library beside the app holds no type.
            }
        }

        return found;
    }

    [GeneratedRegex(@"<\?xml|</[A-Za-z]|^\s*<[A-Za-z][\w:-]*(\s[^<>]*)?/?>?\s*$", RegexOptions.CultureInvariant)]
    private static partial Regex Markup();
}

/// <summary>A type of one of the app's assemblies.</summary>
internal sealed record TypeKey(ModelAssembly Assembly, TypeDefinitionHandle Handle)
{
    public string Name => ModelAssembly.FullName(Assembly.Metadata, Handle);
}
