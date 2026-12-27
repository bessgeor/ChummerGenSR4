using Mono.Cecil;
using Mono.Cecil.Cil;

namespace Parity.MethodList;

/// <summary>A method that a source wrote out.</summary>
/// <param name="File">The library or app that has it.</param>
/// <param name="Method">Its name as <c>Parity.ModelReach</c> notes it.</param>
/// <param name="IsWindow">
/// Whether it belongs to a window or a control, or names a type of Windows Forms.
/// </param>
internal sealed record ListedMethod(string File, string Method, bool IsWindow);

/// <summary>
/// Lists the methods that quick tests could run. As in <c>Parity.ModelReach</c>, only those that the
/// source wrote out count, and here no property that only reads or writes a field.
/// </summary>
internal static class Methods
{
    private const string Windows = "System.Windows.Forms";

    public static List<ListedMethod> Of(string path)
    {
        using ModuleDefinition module = ModuleDefinition.ReadModule(path);
        string file = Path.GetFileName(path);
        return
        [
            .. module.GetTypes().SelectMany(type => type.Methods).Where(IsWritten)
                .Select(method => new ListedMethod(file, Name(method), IsWindow(method))),
        ];
    }

    private static bool IsWritten(MethodDefinition method) =>
        method.HasBody && method.Body.Instructions.Count > 0
        && !IsGenerated(method)
        && !AreGenerated(method.DeclaringType)
        && !IsFieldAccessor(method)
        && !IsEmptyConstructor(method);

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

    private static bool IsWindow(MethodDefinition method) =>
        IsControl(method.DeclaringType) || NamesWindows(method, []);

    /// <summary>Looks into the lambdas and iterators that the method was written with, too.</summary>
    private static bool NamesWindows(MethodDefinition method, HashSet<string> seen)
    {
        if (!seen.Add(method.FullName))
        {
            return false;
        }

        if (method.FullName.Contains(Windows, StringComparison.Ordinal))
        {
            return true;
        }

        IEnumerable<MethodDefinition> parts = StateMachine(method);
        if (method.HasBody)
        {
            IEnumerable<MemberReference> named = method.Body.Instructions
                .Select(item => item.Operand).OfType<MemberReference>()
                .Concat(method.Body.Variables.Select(item => item.VariableType));
            foreach (MemberReference member in named)
            {
                if (member.FullName.Contains(Windows, StringComparison.Ordinal))
                {
                    return true;
                }
            }

            parts = parts.Concat(method.Body.Instructions
                .Select(item => item.Operand).OfType<MethodReference>()
                .Where(item => item.Name.StartsWith('<')
                    && item.DeclaringType.Scope == method.Module)
                .Select(item => item.Resolve())
                .OfType<MethodDefinition>());
        }

        return parts.Any(part => NamesWindows(part, seen));
    }

    /// <summary>What the compiler made of an iterator or an asynchronous method.</summary>
    private static IEnumerable<MethodDefinition> StateMachine(MethodDefinition method) =>
        method.CustomAttributes
            .Where(item => item.AttributeType.Name.EndsWith(
                "StateMachineAttribute",
                StringComparison.Ordinal))
            .Select(item => (item.ConstructorArguments[0].Value as TypeReference)?.Resolve())
            .OfType<TypeDefinition>()
            .SelectMany(type => type.Methods);

    /// <summary>
    /// Whether the type, one around it or one it derives from is of Windows Forms; the references
    /// of its file are not opened for it.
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

    private static bool AreGenerated(TypeDefinition? type) =>
        type is not null && (IsGenerated(type) || AreGenerated(type.DeclaringType));

    private static bool IsGenerated(ICustomAttributeProvider item) =>
        item.HasCustomAttributes && item.CustomAttributes.Any(found =>
            found.AttributeType.FullName
                == "System.Runtime.CompilerServices.CompilerGeneratedAttribute");
}
