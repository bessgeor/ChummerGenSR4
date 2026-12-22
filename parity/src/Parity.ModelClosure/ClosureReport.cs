using System.Text.Json.Serialization;

namespace Parity.ModelClosure;

/// <summary>How a reachable member breaks the rule.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<FindingKind>))]
internal enum FindingKind
{
    /// <summary>It names a type of a forbidden namespace.</summary>
    [JsonStringEnumMemberName("reference")]
    Reference,

    /// <summary>It holds a string that is markup or names a forbidden namespace, so it may do the same by hand.</summary>
    [JsonStringEnumMemberName("literal")]
    Literal,

    /// <summary>It uses an assembly that is neither the framework's nor beside the checked one.</summary>
    [JsonStringEnumMemberName("unresolved")]
    Unresolved,
}

/// <summary>One forbidden use: each type, member and target once, however often the member uses it.</summary>
internal sealed record Finding(string Type, string Member, FindingKind Kind, string Target);

/// <summary>
/// A type no walk reaches because the model only knows the base type or interface it implements, with what it
/// uses of the forbidden namespaces.
/// </summary>
internal sealed record Implementer(string Assembly, string Type, string Implements, int Findings);

internal sealed record ClosureReport(
    int SchemaVersion,
    string Assembly,
    string Root,
    IReadOnlyList<string> Forbidden,
    string TargetFramework,
    IReadOnlyList<string> Assemblies,
    IReadOnlyList<string> Types,
    IReadOnlyList<Finding> Findings,
    IReadOnlyList<Implementer> Implementers);
