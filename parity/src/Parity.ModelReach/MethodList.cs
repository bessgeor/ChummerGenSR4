namespace Parity.ModelReach;

/// <summary>A method a library's own source has, by the number its notes use.</summary>
internal sealed record ListedMethod(int Id, string Type, string Name, string Signature);

/// <summary>
/// The methods of an instrumented library, and how many accessors of a field were left out.
/// </summary>
internal sealed record MethodList(
    int SchemaVersion,
    string Library,
    int FieldAccessors,
    IReadOnlyList<ListedMethod> Methods);
