using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Mono.Cecil;
using Mono.Cecil.Cil;

namespace Parity.MethodChanges;

/// <summary>
/// A method's compiled code as text that is the same in two builds when the code is. What the
/// compiler made of its lambdas, iterators and local functions belongs to it, and the numbers in
/// their names, which shift when another method gets one, are left out.
/// </summary>
internal static partial class MethodText
{
    public static string Of(MethodDefinition method)
    {
        StringBuilder text = new();
        Write(method, text, []);
        return text.ToString();
    }

    public static bool IsGenerated(ICustomAttributeProvider item) =>
        item.HasCustomAttributes && item.CustomAttributes.Any(found =>
            found.AttributeType.FullName
                == "System.Runtime.CompilerServices.CompilerGeneratedAttribute");

    public static bool AreGenerated(TypeDefinition? type) =>
        type is not null && (IsGenerated(type) || AreGenerated(type.DeclaringType));

    private static void Write(MethodDefinition method, StringBuilder text, HashSet<string> seen)
    {
        if (!seen.Add(method.FullName) || !method.HasBody)
        {
            return;
        }

        text.AppendLine(Named(method.ReturnType.FullName));
        foreach (VariableDefinition local in method.Body.Variables)
        {
            text.AppendLine(Named(local.VariableType.FullName));
        }

        Dictionary<Instruction, int> places = [];
        foreach (Instruction instruction in method.Body.Instructions)
        {
            places.Add(instruction, places.Count);
        }

        List<MethodDefinition> parts = [.. StateMachine(method)];
        foreach (Instruction instruction in method.Body.Instructions)
        {
            text.Append(instruction.OpCode.Name).Append(' ')
                .AppendLine(Operand(instruction.Operand, places));
            parts.AddRange(Generated(instruction.Operand, method.Module));
        }

        foreach (ExceptionHandler handler in method.Body.ExceptionHandlers)
        {
            Instruction?[] bounds =
            [
                handler.TryStart, handler.TryEnd, handler.HandlerStart, handler.HandlerEnd,
                handler.FilterStart,
            ];
            text.Append(handler.HandlerType).Append(' ').Append(handler.CatchType?.FullName)
                .AppendLine(string.Concat(bounds.Select(item => $" {Place(item, places)}")));
        }

        foreach (MethodDefinition part in parts)
        {
            Write(part, text, seen);
        }
    }

    private static string Operand(object? operand, Dictionary<Instruction, int> places) =>
        operand switch
        {
            null => "",
            Instruction target => Place(target, places),
            Instruction[] targets => string.Join(' ', targets.Select(item => Place(item, places))),
            VariableDefinition local => $"local {local.Index}",
            ParameterDefinition parameter => $"parameter {parameter.Index}",
            string literal => $"\"{literal}\"",
            MemberReference member => Named(member.FullName),
            IFormattable value => value.ToString(null, CultureInfo.InvariantCulture),
            _ => operand.ToString() ?? "",
        };

    private static string Place(Instruction? target, Dictionary<Instruction, int> places) =>
        target is null ? "end" : places[target].ToString(CultureInfo.InvariantCulture);

    /// <summary>The lambda or local function that an operand names.</summary>
    private static IEnumerable<MethodDefinition> Generated(object? operand, ModuleDefinition module)
    {
        if (operand is not MethodReference reference || reference.DeclaringType.Scope != module)
        {
            return [];
        }

        MethodDefinition? method = reference.Resolve();
        return method?.Name.StartsWith('<') == true ? [method] : [];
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

    private static string Named(string name) => Numbers().Replace(name, "__$1$2");

    [GeneratedRegex(@"(?<=<[^<>]*>\w*)__(DisplayClass)?(\w+\|)?\d+(_\d+)?")]
    private static partial Regex Numbers();
}
