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
    private readonly IReadOnlyList<string> _allowed;
    private readonly Dictionary<string, ModelAssembly> _assemblies = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _framework = new(StringComparer.OrdinalIgnoreCase);
    private readonly ModelAssembly _start;

    public ClosureWalker(string assembly, IReadOnlyList<string> forbidden, IReadOnlyList<string>? allowed = null)
    {
        _forbidden = forbidden;
        _allowed = allowed ?? [];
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
        List<(TypeKey Type, Mention Mention)> mentions = [];
        Queue<TypeKey> queue = new([new TypeKey(_start, rootHandle)]);
        while (queue.TryDequeue(out TypeKey? next))
        {
            if (reached.Add(next))
            {
                TypeVisit visit = new(next, this, findings);
                foreach (TypeKey other in visit.Run())
                {
                    queue.Enqueue(other);
                }

                mentions.AddRange(visit.Mentions.Select(mention => (next, mention)));
            }
        }

        List<(Implementer Implementer, IReadOnlyList<TypeKey> Behind)> implementers = Implementers(reached);
        HashSet<TypeKey> doors = [.. implementers.SelectMany(item => item.Behind)];
        foreach ((TypeKey type, Mention mention) in mentions.Where(
            item => doors.Contains(item.Mention.Type) && item.Type != item.Mention.Type
                && !_allowed.Contains(item.Mention.Type.Name)))
        {
            findings.Add(new Finding(type.Name, mention.Member, FindingKind.Interface, mention.Type.Name));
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
                .ThenBy(item => item.Member, StringComparer.Ordinal).ThenBy(item => item.Target, StringComparer.Ordinal)
                .ThenBy(item => item.Kind)],
            [.. implementers.Select(item => item.Implementer).OrderBy(item => item.Type, StringComparer.Ordinal)]);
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

    /// <summary>
    /// The types outside the model that stand behind its interfaces and base types and use a forbidden namespace,
    /// themselves or through what they reach, each with the model's types it stands behind.
    /// </summary>
    private List<(Implementer Implementer, IReadOnlyList<TypeKey> Behind)> Implementers(HashSet<TypeKey> reached)
    {
        List<(Implementer, IReadOnlyList<TypeKey>)> found = [];
        // The app itself, which the model does not name, may implement the model's interfaces.
        foreach (ModelAssembly assembly in AppAssemblies())
        {
            foreach (TypeDefinitionHandle handle in assembly.Metadata.TypeDefinitions)
            {
                TypeKey type = new(assembly, handle);
                if (reached.Contains(type) || Behind(type, reached) is not { Count: > 0 } behind)
                {
                    continue;
                }

                int uses = UsesOutside(type, reached);
                if (uses > 0)
                {
                    found.Add((new Implementer(assembly.Name, type.Name, behind[0].Name, uses), behind));
                }
            }
        }

        return found;
    }

    /// <summary>The model's types that a type outside it derives from or implements, also through types between them.</summary>
    private List<TypeKey> Behind(TypeKey type, HashSet<TypeKey> reached)
    {
        List<TypeKey> found = [];
        HashSet<TypeKey> seen = [type];
        Queue<TypeKey> queue = new([type]);
        while (queue.TryDequeue(out TypeKey? next))
        {
            foreach (TypeKey parent in new TypeVisit(next, this, []).Parents().Where(seen.Add))
            {
                if (reached.Contains(parent))
                {
                    found.Add(parent);
                }
                else
                {
                    queue.Enqueue(parent);
                }
            }
        }

        return found;
    }

    /// <summary>The forbidden references and texts in a type outside the model and in the others outside it that it reaches.</summary>
    private int UsesOutside(TypeKey start, HashSet<TypeKey> reached)
    {
        HashSet<Finding> findings = [];
        HashSet<TypeKey> seen = [start];
        Queue<TypeKey> queue = new([start]);
        while (queue.TryDequeue(out TypeKey? next))
        {
            foreach (TypeKey other in new TypeVisit(next, this, findings).Run())
            {
                if (!reached.Contains(other) && seen.Add(other))
                {
                    queue.Enqueue(other);
                }
            }
        }

        return findings.Count(item => item.Kind is FindingKind.Reference or FindingKind.Literal);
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
