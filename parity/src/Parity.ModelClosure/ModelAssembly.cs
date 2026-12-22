using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;

namespace Parity.ModelClosure;

/// <summary>An assembly the walk goes through, with its types by full name.</summary>
internal sealed class ModelAssembly : IDisposable
{
    private readonly PEReader _file;

    private ModelAssembly(PEReader file, string path)
    {
        _file = file;
        Path = path;
        Metadata = file.GetMetadataReader();
        Name = Metadata.GetString(Metadata.GetAssemblyDefinition().Name);
        TypesByName = Metadata.TypeDefinitions.ToDictionary(handle => FullName(Metadata, handle));
    }

    public string Path { get; }

    public string Name { get; }

    public MetadataReader Metadata { get; }

    public bool IsSigned => !Metadata.GetAssemblyDefinition().PublicKey.IsNil;

    public IReadOnlyDictionary<string, TypeDefinitionHandle> TypesByName { get; }

    public static ModelAssembly Open(string path)
    {
        PEReader? file = null;
        try
        {
            file = new PEReader(new MemoryStream(File.ReadAllBytes(path)));
            return new ModelAssembly(file, path);
        }
        catch (Exception error) when (error is IOException or BadImageFormatException or InvalidOperationException
            or UnauthorizedAccessException)
        {
            file?.Dispose();
            throw new ClosureException($"The assembly {path} cannot be read: {error.Message}");
        }
    }

    public MethodBodyBlock Body(MethodDefinition method) => _file.GetMethodBody(method.RelativeVirtualAddress);

    /// <summary>The value of the assembly's TargetFrameworkAttribute, such as <c>.NETStandard,Version=v2.0</c>.</summary>
    public string TargetFramework()
    {
        foreach (CustomAttributeHandle handle in Metadata.GetAssemblyDefinition().GetCustomAttributes())
        {
            CustomAttribute attribute = Metadata.GetCustomAttribute(handle);
            if (attribute.Constructor.Kind != HandleKind.MemberReference)
            {
                continue;
            }

            EntityHandle parent = Metadata.GetMemberReference((MemberReferenceHandle)attribute.Constructor).Parent;
            if (parent.Kind != HandleKind.TypeReference
                || FullName(Metadata, (TypeReferenceHandle)parent) != "System.Runtime.Versioning.TargetFrameworkAttribute")
            {
                continue;
            }

            BlobReader value = Metadata.GetBlobReader(attribute.Value);
            value.ReadUInt16();
            return value.ReadSerializedString() ?? "";
        }

        return "";
    }

    public static string FullName(MetadataReader metadata, TypeDefinitionHandle handle)
    {
        TypeDefinition type = metadata.GetTypeDefinition(handle);
        string name = metadata.GetString(type.Name);
        TypeDefinitionHandle outer = type.GetDeclaringType();
        return outer.IsNil ? Qualified(metadata.GetString(type.Namespace), name) : $"{FullName(metadata, outer)}/{name}";
    }

    public static string FullName(MetadataReader metadata, TypeReferenceHandle handle)
    {
        TypeReference type = metadata.GetTypeReference(handle);
        string name = metadata.GetString(type.Name);
        return type.ResolutionScope.Kind == HandleKind.TypeReference
            ? $"{FullName(metadata, (TypeReferenceHandle)type.ResolutionScope)}/{name}"
            : Qualified(metadata.GetString(type.Namespace), name);
    }

    public void Dispose() => _file.Dispose();

    private static string Qualified(string space, string name) => space.Length == 0 ? name : $"{space}.{name}";
}
