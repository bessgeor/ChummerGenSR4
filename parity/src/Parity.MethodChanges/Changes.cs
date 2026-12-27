using Mono.Cecil;
using Mono.Cecil.Cil;

namespace Parity.MethodChanges;

/// <summary>A method that is new or whose code is another one than before.</summary>
/// <param name="File">The library or app that has it.</param>
/// <param name="Method">Its name as <c>Parity.ModelReach</c> writes it.</param>
/// <param name="IsWindow">
/// Whether it belongs to a window or a control, or names a type of Windows Forms.
/// </param>
internal sealed record ChangedMethod(string File, string Method, bool IsNew, bool IsWindow);

/// <summary>
/// Compares the methods that two builds of an app and its libraries have. As in <c>Parity.ModelReach</c>, only
/// those that the source wrote out count, and here no property that only reads or writes a field.
/// </summary>
internal static class Changes
{
    private const string Windows = "System.Windows.Forms";

    /// <summary>
    /// Takes all files of a build together, so a method that only moved from one to another is no
    /// change.
    /// </summary>
    public static List<ChangedMethod> Between(
        IEnumerable<string> before,
        IEnumerable<string> after)
    {
        Dictionary<string, string> known = [];
        foreach (string file in before)
        {
            using ModuleDefinition old = ModuleDefinition.ReadModule(file);
            foreach (MethodDefinition method in Written(old))
            {
                known[method.FullName] = MethodText.Of(method);
            }
        }

        List<ChangedMethod> changed = [];
        foreach (string file in after)
        {
            using ModuleDefinition now = ModuleDefinition.ReadModule(file);
            foreach (MethodDefinition method in Written(now))
            {
                string text = MethodText.Of(method);
                bool isNew = !known.TryGetValue(method.FullName, out string? earlier);
                if (isNew || text != earlier)
                {
                    bool isWindow = IsControl(method.DeclaringType)
                        || method.FullName.Contains(Windows, StringComparison.Ordinal)
                        || text.Contains(Windows, StringComparison.Ordinal);
                    string from = Path.GetFileName(file);
                    changed.Add(new ChangedMethod(from, Name(method), isNew, isWindow));
                }
            }
        }

        return changed;
    }

    private static IEnumerable<MethodDefinition> Written(ModuleDefinition module) =>
        module.GetTypes().SelectMany(type => type.Methods).Where(method =>
            method.HasBody && method.Body.Instructions.Count > 0
            && !MethodText.IsGenerated(method)
            && !MethodText.AreGenerated(method.DeclaringType)
            && !IsFieldAccessor(method)
            && !IsEmptyConstructor(method));

    private static string Name(MethodDefinition method)
    {
        IEnumerable<string> parameters = method.Parameters.Select(item => item.ParameterType.Name);
        return $"{method.DeclaringType.FullName}.{method.Name}({string.Join(", ", parameters)})";
    }

    private static bool IsFieldAccessor(MethodDefinition method) =>
        (method.IsGetter || method.IsSetter) && Codes(method).All(code =>
            code is Code.Ldarg_0 or Code.Ldarg_1 or Code.Ldfld or Code.Stfld
                or Code.Ldsfld or Code.Stsfld or Code.Ret);

    /// <summary>One that only calls the base's, which the compiler writes when the source has none.</summary>
    private static bool IsEmptyConstructor(MethodDefinition method) =>
        method.IsConstructor && !method.HasParameters
        && Codes(method).SequenceEqual([Code.Ldarg_0, Code.Call, Code.Ret]);

    private static IEnumerable<Code> Codes(MethodDefinition method) =>
        method.Body.Instructions.Select(item => item.OpCode.Code)
            .Where(code => code is not (Code.Nop or Code.Br_S or Code.Stloc_0 or Code.Ldloc_0));

    /// <summary>
    /// Whether the type, one around it or one it derives from is of Windows Forms; the library's own
    /// references are not opened for it.
    /// </summary>
    private static bool IsControl(TypeDefinition? type)
    {
        for (TypeDefinition? own = type; own is not null;)
        {
            TypeReference? parent = own.BaseType;
            if (parent?.FullName.StartsWith(Windows, StringComparison.Ordinal) == true)
            {
                return true;
            }

            own = parent is null ? null : type!.Module.GetType(parent.FullName);
        }

        return type?.DeclaringType is not null && IsControl(type.DeclaringType);
    }
}
