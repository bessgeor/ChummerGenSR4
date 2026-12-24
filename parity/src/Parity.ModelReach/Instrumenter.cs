using System.Runtime.CompilerServices;
using Mono.Cecil;
using Mono.Cecil.Cil;

namespace Parity.ModelReach;

/// <summary>
/// Makes every method of a library that its source wrote out call the probe first, a property's
/// accessors included. What the compiler wrote (closures, iterators) is left out, so that it does
/// not make the share look higher. Nothing else of the library changes.
/// </summary>
internal static class Instrumenter
{
    public static MethodList Instrument(string library, string probe)
    {
        using DefaultAssemblyResolver resolver = new();
        resolver.AddSearchDirectory(Path.GetDirectoryName(library)!);
        ReaderParameters reading = new() { AssemblyResolver = resolver, InMemory = true };
        using ModuleDefinition module = ModuleDefinition.ReadModule(library, reading);
        using ModuleDefinition probeModule = ModuleDefinition.ReadModule(probe, reading);
        if (module.AssemblyReferences.Any(item => item.Name == probeModule.Assembly.Name.Name))
        {
            throw new ReachException($"{library} is instrumented already.");
        }

        MethodReference hit = module.ImportReference(HitMethod(probeModule));
        List<ListedMethod> listed = [];
        IEnumerable<MethodDefinition> methods = module.GetTypes().SelectMany(type => type.Methods);
        foreach (MethodDefinition method in methods.Where(IsWritten))
        {
            bool accessor = IsFieldAccessor(method);
            int id = listed.Count;
            Instruction first = method.Body.Instructions[0];
            ILProcessor code = method.Body.GetILProcessor();
            code.InsertBefore(first, code.Create(OpCodes.Ldc_I4, id));
            code.InsertBefore(first, code.Create(OpCodes.Call, hit));
            IEnumerable<string> parameters = method.Parameters.Select(item => item.ParameterType.Name);
            string signature = $"({string.Join(", ", parameters)})";
            string type = method.DeclaringType.FullName;
            listed.Add(new ListedMethod(id, type, method.Name, signature, accessor));
        }

        if (listed.Count == 0)
        {
            throw new ReachException($"{library} has no method to instrument.");
        }

        module.Write(library);
        return new MethodList(2, Path.GetFileName(library), listed);
    }

    private static MethodDefinition HitMethod(ModuleDefinition probe) =>
        probe.GetTypes()
            .Where(type => type.Name == "Probe")
            .SelectMany(type => type.Methods)
            .SingleOrDefault(method => method.Name == "Hit")
        ?? throw new ReachException($"{probe.FileName} has no probe.");

    private static bool IsWritten(MethodDefinition method) =>
        method.HasBody && method.Body.Instructions.Count > 0
        && (!IsGenerated(method) || method.IsGetter || method.IsSetter)
        && !AreGenerated(method.DeclaringType);

    /// <summary>A getter that returns a field, or a setter that stores its value in one.</summary>
    private static bool IsFieldAccessor(MethodDefinition method)
    {
        if (!method.IsGetter && !method.IsSetter)
        {
            return false;
        }

        // A debug build adds no-ops, a local and a branch to the return.
        IEnumerable<Code> codes = method.Body.Instructions.Select(item => item.OpCode.Code)
            .Where(code => code is not (Code.Nop or Code.Br_S or Code.Stloc_0 or Code.Ldloc_0));
        return codes.All(code => code is Code.Ldarg_0 or Code.Ldarg_1 or Code.Ldfld or Code.Stfld
            or Code.Ldsfld or Code.Stsfld or Code.Ret);
    }

    private static bool AreGenerated(TypeDefinition? type) =>
        type is not null && (IsGenerated(type) || AreGenerated(type.DeclaringType));

    private static bool IsGenerated(ICustomAttributeProvider item) =>
        item.HasCustomAttributes && item.CustomAttributes.Any(
            found => found.AttributeType.FullName == typeof(CompilerGeneratedAttribute).FullName);
}
