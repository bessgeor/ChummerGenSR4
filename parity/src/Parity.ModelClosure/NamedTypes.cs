using System.Collections.Immutable;
using System.Reflection.Metadata;

namespace Parity.ModelClosure;

/// <summary>
/// Hands every type a signature names to <paramref name="named"/>. A decoded value says whether the type leaves open
/// what it holds: it is <c>object</c> or <c>dynamic</c>, a framework type a control can pass as, a type parameter
/// without a constraint, or made of one of them.
/// </summary>
internal sealed class NamedTypes(Action<EntityHandle> named) : ISignatureTypeProvider<bool, OpenParameters?>
{
    /// <summary>The framework's types that a control, a tree node or a list of them can be passed as.</summary>
    private static readonly HashSet<string> Wide =
    [
        "System.MarshalByRefObject", "System.IDisposable", "System.ICloneable", "System.EventArgs", "System.Delegate",
        "System.MulticastDelegate", "System.WeakReference", "System.ComponentModel.Component",
        "System.ComponentModel.IComponent", "System.ComponentModel.IContainer", "System.ComponentModel.ISite",
        "System.ComponentModel.ISynchronizeInvoke", "System.Runtime.Serialization.ISerializable",
    ];

    public bool GetTypeFromDefinition(MetadataReader reader, TypeDefinitionHandle handle, byte rawTypeKind) => Name(handle);

    public bool GetTypeFromReference(MetadataReader reader, TypeReferenceHandle handle, byte rawTypeKind)
    {
        Name(handle);
        string name = ModelAssembly.FullName(reader, handle);
        return Wide.Contains(name) || IsUntypedCollection(name);
    }

    public bool GetTypeFromSpecification(
        MetadataReader reader,
        OpenParameters? genericContext,
        TypeSpecificationHandle handle,
        byte rawTypeKind) =>
        reader.GetTypeSpecification(handle).DecodeSignature(this, genericContext);

    public bool GetArrayType(bool elementType, ArrayShape shape) => elementType;

    public bool GetByReferenceType(bool elementType) => elementType;

    public bool GetFunctionPointerType(MethodSignature<bool> signature) => signature.ReturnType;

    public bool GetGenericInstantiation(bool genericType, ImmutableArray<bool> typeArguments) =>
        typeArguments.Contains(true);

    public bool GetGenericMethodParameter(OpenParameters? genericContext, int index) =>
        genericContext?.Method.ElementAtOrDefault(index) ?? false;

    public bool GetGenericTypeParameter(OpenParameters? genericContext, int index) =>
        genericContext?.Type.ElementAtOrDefault(index) ?? false;

    public bool GetModifiedType(bool modifier, bool unmodifiedType, bool isRequired) => unmodifiedType;

    public bool GetPinnedType(bool elementType) => elementType;

    public bool GetPointerType(bool elementType) => elementType;

    public bool GetPrimitiveType(PrimitiveTypeCode typeCode) => typeCode == PrimitiveTypeCode.Object;

    public bool GetSZArrayType(bool elementType) => elementType;

    private bool Name(EntityHandle handle)
    {
        named(handle);
        return false;
    }

    private static bool IsUntypedCollection(string name) =>
        name.StartsWith("System.Collections.", StringComparison.Ordinal)
        && name.LastIndexOf('.') == "System.Collections".Length;
}

/// <summary>Which type parameters of a type and of its method have no constraint, by their position.</summary>
internal sealed record OpenParameters(IReadOnlyList<bool> Type, IReadOnlyList<bool> Method);
