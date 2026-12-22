using System.Reflection.Metadata;
using System.Text;

namespace Parity.ModelClosure;

/// <summary>Collects what one type names: the app's types to walk next, and its forbidden uses.</summary>
internal sealed class TypeVisit
{
    private readonly TypeKey _type;
    private readonly ClosureWalker _walker;
    private readonly HashSet<Finding> _findings;
    private readonly MetadataReader _metadata;
    private readonly NamedTypes _signatures;
    private readonly HashSet<TypeKey> _next = [];
    private string _member = "";

    public TypeVisit(TypeKey type, ClosureWalker walker, HashSet<Finding> findings)
    {
        _type = type;
        _walker = walker;
        _findings = findings;
        _metadata = type.Assembly.Metadata;
        _signatures = new NamedTypes(Name);
    }

    public IReadOnlyCollection<TypeKey> Run()
    {
        TypeDefinition type = _metadata.GetTypeDefinition(_type.Handle);
        At("(declaration)");
        NameParents(type);
        Attributes(type.GetCustomAttributes());
        Constraints(type.GetGenericParameters());
        foreach (TypeDefinitionHandle nested in type.GetNestedTypes())
        {
            Name(nested);
        }

        foreach (FieldDefinitionHandle handle in type.GetFields())
        {
            FieldDefinition field = _metadata.GetFieldDefinition(handle);
            At(_metadata.GetString(field.Name));
            field.DecodeSignature(_signatures, null);
            Attributes(field.GetCustomAttributes());
            ConstantHandle constant = field.GetDefaultValue();
            if (!constant.IsNil && _metadata.GetConstant(constant) is { TypeCode: ConstantTypeCode.String } value)
            {
                BlobReader blob = _metadata.GetBlobReader(value.Value);
                Text(blob.ReadUTF16(blob.Length));
            }
        }

        foreach (PropertyDefinitionHandle handle in type.GetProperties())
        {
            PropertyDefinition property = _metadata.GetPropertyDefinition(handle);
            At(_metadata.GetString(property.Name));
            Attributes(property.GetCustomAttributes());
        }

        foreach (EventDefinitionHandle handle in type.GetEvents())
        {
            EventDefinition definition = _metadata.GetEventDefinition(handle);
            At(_metadata.GetString(definition.Name));
            Attributes(definition.GetCustomAttributes());
        }

        foreach (MethodDefinitionHandle handle in type.GetMethods())
        {
            Method(_metadata.GetMethodDefinition(handle));
        }

        return _next;
    }

    /// <summary>The app's types this one derives from or implements.</summary>
    public IReadOnlyCollection<TypeKey> Parents()
    {
        TypeVisit parents = new(_type, _walker, []);
        parents.NameParents(_metadata.GetTypeDefinition(_type.Handle));
        return parents._next;
    }

    private void NameParents(TypeDefinition type)
    {
        Name(type.BaseType);
        foreach (InterfaceImplementationHandle handle in type.GetInterfaceImplementations())
        {
            Name(_metadata.GetInterfaceImplementation(handle).Interface);
        }
    }

    private void Method(MethodDefinition method)
    {
        At(_metadata.GetString(method.Name));
        method.DecodeSignature(_signatures, null);
        Attributes(method.GetCustomAttributes());
        // The return value is the parameter before the first.
        foreach (ParameterHandle handle in method.GetParameters())
        {
            Attributes(_metadata.GetParameter(handle).GetCustomAttributes());
        }

        Constraints(method.GetGenericParameters());
        if (method.RelativeVirtualAddress == 0)
        {
            return;
        }

        MethodBodyBlock body = _type.Assembly.Body(method);
        if (!body.LocalSignature.IsNil)
        {
            _metadata.GetStandaloneSignature(body.LocalSignature).DecodeLocalSignature(_signatures, null);
        }

        foreach (ExceptionRegion region in body.ExceptionRegions)
        {
            Name(region.CatchType);
        }

        InstructionReader.Read(body.GetILReader(), Name, handle => Text(_metadata.GetUserString(handle)));
    }

    private void Attributes(CustomAttributeHandleCollection attributes)
    {
        foreach (CustomAttributeHandle handle in attributes)
        {
            CustomAttribute attribute = _metadata.GetCustomAttribute(handle);
            Name(attribute.Constructor);
            // A typeof argument is stored as the type's name.
            string values = Encoding.UTF8.GetString(_metadata.GetBlobBytes(attribute.Value));
            if (_walker.NamesForbidden(values))
            {
                Add(FindingKind.Literal, "attribute argument");
            }
        }
    }

    private void Constraints(GenericParameterHandleCollection parameters)
    {
        foreach (GenericParameterHandle handle in parameters)
        {
            Attributes(_metadata.GetGenericParameter(handle).GetCustomAttributes());
            foreach (GenericParameterConstraintHandle constraint in _metadata.GetGenericParameter(handle).GetConstraints())
            {
                Name(_metadata.GetGenericParameterConstraint(constraint).Type);
            }
        }
    }

    private void Name(EntityHandle handle)
    {
        if (handle.IsNil)
        {
            return;
        }

        switch (handle.Kind)
        {
            case HandleKind.TypeDefinition:
                _next.Add(new TypeKey(_type.Assembly, (TypeDefinitionHandle)handle));
                break;
            case HandleKind.TypeReference:
                Reference((TypeReferenceHandle)handle);
                break;
            case HandleKind.TypeSpecification:
                _metadata.GetTypeSpecification((TypeSpecificationHandle)handle).DecodeSignature(_signatures, null);
                break;
            case HandleKind.MethodDefinition:
                Name(_metadata.GetMethodDefinition((MethodDefinitionHandle)handle).GetDeclaringType());
                break;
            case HandleKind.FieldDefinition:
                Name(_metadata.GetFieldDefinition((FieldDefinitionHandle)handle).GetDeclaringType());
                break;
            case HandleKind.MethodSpecification:
                MethodSpecification method = _metadata.GetMethodSpecification((MethodSpecificationHandle)handle);
                Name(method.Method);
                method.DecodeSignature(_signatures, null);
                break;
            case HandleKind.MemberReference:
                MemberReference member = _metadata.GetMemberReference((MemberReferenceHandle)handle);
                Name(member.Parent);
                if (member.GetKind() == MemberReferenceKind.Method)
                {
                    member.DecodeMethodSignature(_signatures, null);
                }
                else
                {
                    member.DecodeFieldSignature(_signatures, null);
                }

                break;
            case HandleKind.StandaloneSignature:
                _metadata.GetStandaloneSignature((StandaloneSignatureHandle)handle).DecodeMethodSignature(_signatures, null);
                break;
        }
    }

    private void Reference(TypeReferenceHandle handle)
    {
        string name = ModelAssembly.FullName(_metadata, handle);
        if (_walker.IsForbidden(name))
        {
            Add(FindingKind.Reference, name);
            return;
        }

        EntityHandle scope = _metadata.GetTypeReference(handle).ResolutionScope;
        while (scope.Kind == HandleKind.TypeReference)
        {
            scope = _metadata.GetTypeReference((TypeReferenceHandle)scope).ResolutionScope;
        }

        if (scope.Kind != HandleKind.AssemblyReference)
        {
            return;
        }

        string assemblyName = _metadata.GetString(_metadata.GetAssemblyReference((AssemblyReferenceHandle)scope).Name);
        ModelAssembly? assembly = _walker.Find(assemblyName);
        if (assembly is not null && assembly.TypesByName.TryGetValue(name, out TypeDefinitionHandle found))
        {
            _next.Add(new TypeKey(assembly, found));
        }
        else if (assembly is not null || !ClosureWalker.IsFramework(assemblyName))
        {
            Add(FindingKind.Unresolved, $"{name}, {assemblyName}");
        }
    }

    private void At(string member) => _member = member;

    private void Text(string text)
    {
        if (_walker.IsForbiddenText(text))
        {
            Add(FindingKind.Literal, text.Length <= 80 ? text : text[..80]);
        }
    }

    private void Add(FindingKind kind, string target) => _findings.Add(new Finding(_type.Name, _member, kind, target));
}
