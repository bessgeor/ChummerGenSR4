namespace Parity.ModelReach;

/// <summary>A method a library's own source has, by the number its notes use.</summary>
/// <param name="Accessor">Whether it only reads or writes a field.</param>
internal sealed record ListedMethod(
    int Id,
    string Type,
    string Name,
    string Signature,
    bool Accessor);

/// <summary>
/// The methods of an instrumented library.
/// </summary>
internal sealed record MethodList(
    int SchemaVersion,
    string Library,
    IReadOnlyList<ListedMethod> Methods);
