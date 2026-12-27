using System.Reflection;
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
    private readonly HashSet<Mention> _mentions = [];
    private string _member = "";

    public TypeVisit(TypeKey type, ClosureWalker walker, HashSet<Finding> findings)
    {
        _type = type;
        _walker = walker;
        _findings = findings;
        _metadata = type.Assembly.Metadata;
        _signatures = new NamedTypes(Name);
    }

    /// <summary>The app's types the type names, each with the member that names it.</summary>
    public IReadOnlyCollection<Mention> Mentions => _mentions;

    public IReadOnlyCollection<TypeKey> Run()
    {
        TypeDefinition type = _metadata.GetTypeDefinition(_type.Handle);
        At("(declaration)");
        bool[] openOfType = Open(type.GetGenericParameters());
        bool isDelegate = IsDelegate(type);
        bool isGenerated = ModelAssembly.FullName(_metadata, _type.Handle).Contains('<', StringComparison.Ordinal);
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
            bool isOpen = field.DecodeSignature(_signatures, new OpenParameters(openOfType, []));
            // What the compiler keeps for a lambda or an iterator came in through the method it belongs to.
            if (isOpen && !isGenerated && !_metadata.GetString(field.Name).StartsWith('<'))
            {
                Add(FindingKind.Untyped, "field");
            }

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
            MethodDefinition method = _metadata.GetMethodDefinition(handle);
            Method(method);
            if (!isGenerated)
            {
                ComesInUntyped(method, openOfType, isDelegate);
            }
        }

        return _next;
    }

    /// <summary>
    /// Notes what the method takes in without saying its type. What the app writes hands values in by its parameters;
    /// what the app implements for the model, an interface's method or a delegate, by its result. A method that the
    /// framework prescribes, such as <c>Equals(object)</c>, has no choice.
    /// </summary>
    private void ComesInUntyped(MethodDefinition method, bool[] openOfType, bool isDelegate)
    {
        string name = _metadata.GetString(method.Name);
        bool isAbstract = method.Attributes.HasFlag(MethodAttributes.Abstract);
        bool isPrescribed = method.Attributes.HasFlag(MethodAttributes.Virtual) && !isAbstract
            && (!method.Attributes.HasFlag(MethodAttributes.NewSlot) || method.Attributes.HasFlag(MethodAttributes.Final))
            && !ImplementsOwn(name);
        if (isPrescribed || (isDelegate && name != "Invoke"))
        {
            return;
        }

        OpenParameters open = new(openOfType, Open(method.GetGenericParameters()));
        MethodSignature<bool> signature = method.DecodeSignature(_signatures, open);
        if (isAbstract || isDelegate ? signature.ReturnType : signature.ParameterTypes.Contains(true))
        {
            Add(FindingKind.Untyped, isAbstract || isDelegate ? "result" : "parameter");
        }
    }

    /// <summary>Whether an interface or base type of the app has a method of that name.</summary>
    private bool ImplementsOwn(string method) =>
        Parents().Any(parent => parent.Assembly.Metadata.GetTypeDefinition(parent.Handle).GetMethods().Any(
            handle => parent.Assembly.Metadata.GetString(parent.Assembly.Metadata.GetMethodDefinition(handle).Name) == method));

    private bool IsDelegate(TypeDefinition type) =>
        type.BaseType.Kind == HandleKind.TypeReference
        && ModelAssembly.FullName(_metadata, (TypeReferenceHandle)type.BaseType) == "System.MulticastDelegate";

    private bool[] Open(GenericParameterHandleCollection parameters) =>
        [.. parameters.Select(handle => _metadata.GetGenericParameter(handle).GetConstraints().Count == 0)];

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
                Reach(new TypeKey(_type.Assembly, (TypeDefinitionHandle)handle));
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
                LateBound(member);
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

        if (IsLateBound(name))
        {
            Add(FindingKind.LateBound, name);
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
            Reach(new TypeKey(assembly, found));
        }
        else if (assembly is not null || !ClosureWalker.IsFramework(assemblyName))
        {
            Add(FindingKind.Unresolved, $"{name}, {assemblyName}");
        }
    }

    /// <summary>Calls that pick a type or member while they run, on types that are otherwise fine to use.</summary>
    private void LateBound(MemberReference member)
    {
        if (member.Parent.Kind != HandleKind.TypeReference)
        {
            return;
        }

        string call = ModelAssembly.FullName(_metadata, (TypeReferenceHandle)member.Parent) + "." + _metadata.GetString(member.Name);
        bool isGeneric = member.GetKind() == MemberReferenceKind.Method
            && member.DecodeMethodSignature(_signatures, null).GenericParameterCount > 0;
        // new T() is a generic Activator.CreateInstance, whose type is named where it is used.
        if (call is "System.Type.InvokeMember" or "System.Delegate.DynamicInvoke"
            || (call == "System.Activator.CreateInstance" && !isGeneric))
        {
            Add(FindingKind.LateBound, call);
        }
    }

    /// <summary>The binder behind <c>dynamic</c>, reflection (not its attributes on an assembly) and expressions.</summary>
    private static bool IsLateBound(string typeName) =>
        typeName.StartsWith("Microsoft.CSharp.RuntimeBinder.", StringComparison.Ordinal)
        || typeName.StartsWith("System.Linq.Expressions.", StringComparison.Ordinal)
        || (typeName.StartsWith("System.Reflection.", StringComparison.Ordinal)
            && !typeName.EndsWith("Attribute", StringComparison.Ordinal));

    private void Reach(TypeKey type)
    {
        _next.Add(type);
        _mentions.Add(new Mention(_member, type));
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

/// <summary>A member of a type that names a type of the app.</summary>
internal sealed record Mention(string Member, TypeKey Type);
