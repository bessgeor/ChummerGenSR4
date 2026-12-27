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

    /// <summary>It picks a type or member while it runs: <c>dynamic</c>, reflection, a delegate's late call.</summary>
    [JsonStringEnumMemberName("late-bound")]
    LateBound,

    /// <summary>It takes in or keeps a value whose type it does not say, so the value may be of a forbidden namespace.</summary>
    [JsonStringEnumMemberName("untyped")]
    Untyped,

    /// <summary>It names an interface or base type of the model that code with a forbidden namespace stands behind.</summary>
    [JsonStringEnumMemberName("interface")]
    Interface,
}

/// <summary>One forbidden use: each type, member and target once, however often the member uses it.</summary>
internal sealed record Finding(string Type, string Member, FindingKind Kind, string Target);

/// <summary>
/// A type no walk reaches because the model only knows the base type or interface it implements, with what it
/// uses of the forbidden namespaces, in itself and in the types outside the model that it reaches.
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
