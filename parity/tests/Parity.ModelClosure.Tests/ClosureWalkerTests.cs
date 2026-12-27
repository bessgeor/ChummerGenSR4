namespace Parity.ModelClosure.Tests;

public sealed class ClosureWalkerTests
{
    private const string Models = "Parity.ModelClosure.Tests.Models.";

    private static readonly string Assembly = typeof(ClosureWalkerTests).Assembly.Location;

    [Fact]
    public void AModelWithoutXmlHasNoFinding()
    {
        ClosureReport report = Walk("CleanModel");
        Assert.Empty(report.Findings);
        Assert.Contains(Models + "CleanPart", report.Types);
        Assert.StartsWith(".NETCoreApp", report.TargetFramework, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("DirectModel", "DirectModel", "Name", "System.Xml.XmlNode")]
    [InlineData("BodyModel", "BodyModel", "Count", "System.Xml.XmlDocument")]
    [InlineData("GenericModel", "GenericModel", "get_Elements", "System.Xml.XmlElement")]
    [InlineData("IndirectModel", "DirectModel", "Name", "System.Xml.XmlNode")]
    [InlineData("DerivedModel", "BaseModel", "get_Node", "System.Xml.XmlNode")]
    [InlineData("SwitchModel", "SwitchModel", "Name", "System.Xml.XmlDocument")]
    public void AForbiddenTypeIsFoundWhereItIsUsed(string root, string type, string member, string target)
    {
        Assert.Contains(new Finding(Models + type, member, FindingKind.Reference, target), Walk(root).Findings);
    }

    [Fact]
    public void ALambdaCountsAsItsModel()
    {
        Assert.Contains(Walk("LambdaModel").Findings, item => item.Target == "System.Xml.XmlDocument");
    }

    [Theory]
    [InlineData("HandWrittenModel")]
    [InlineData("ReflectionModel")]
    [InlineData("AttributeModel")]
    [InlineData("ParameterModel")]
    [InlineData("ReturnModel")]
    [InlineData("EventModel")]
    public void XmlWithoutAReferenceIsFoundInTheStrings(string root)
    {
        Assert.Contains(Walk(root).Findings, item => item.Kind == FindingKind.Literal);
    }

    [Fact]
    public void AnImplementerTheModelDoesNotNameIsFoundWhereTheModelNamesItsInterface()
    {
        ClosureReport report = Walk("HookModel");
        Assert.All(report.Findings, item => Assert.Equal((FindingKind.Interface, Models + "IStore"), (item.Kind, item.Target)));
        Assert.Contains(report.Findings, item => (item.Type, item.Member) == (Models + "HookModel", "set_Store"));
        Implementer found = Assert.Single(report.Implementers);
        Assert.Equal((Models + "XmlStore", Models + "IStore"), (found.Type, found.Implements));
        Assert.True(found.Findings > 0);
    }

    [Theory]
    [InlineData("HelpedHookModel", "IHelpedStore")]
    [InlineData("InheritedHookModel", "IInheritedStore")]
    public void AnImplementerCountsForWhatItReachesAndForWhatStandsBetween(string root, string door)
    {
        Assert.Contains(
            Walk(root).Findings, item => item.Kind == FindingKind.Interface && item.Target == Models + door);
    }

    [Fact]
    public void AnAllowedInterfaceIsNoFindingButItsImplementerIsListed()
    {
        using ClosureWalker walker = new(Assembly, ["System.Xml"], [Models + "IStore"]);
        ClosureReport report = walker.Walk(Models + "HookModel");
        Assert.Empty(report.Findings);
        Assert.Single(report.Implementers);
    }

    [Theory]
    [InlineData("ObjectFieldModel", "Held", "field")]
    [InlineData("ObjectListModel", "Held", "field")]
    [InlineData("OldListModel", "Held", "field")]
    [InlineData("WideFieldModel", "Held", "field")]
    [InlineData("ObjectParameterModel", "Hold", "parameter")]
    [InlineData("ObjectParameterModel", "HoldAny", "parameter")]
    [InlineData("AskingModel", "Invoke", "result", "GiveObject")]
    [InlineData("AskingInterfaceModel", "Give", "result", "IGiver")]
    public void WhatComesInWithoutItsTypeIsFound(string root, string member, string target, string? type = null)
    {
        Assert.Contains(new Finding(Models + (type ?? root), member, FindingKind.Untyped, target), Walk(root).Findings);
    }

    [Theory]
    [InlineData("DynamicModel", "Microsoft.CSharp.RuntimeBinder.Binder")]
    [InlineData("MemberByNameModel", "System.Reflection.PropertyInfo")]
    [InlineData("MadeByTypeModel", "System.Activator.CreateInstance")]
    [InlineData("InvokedModel", "System.Delegate.DynamicInvoke")]
    public void WhatIsChosenWhileRunningIsFound(string root, string target)
    {
        Assert.Contains(Walk(root).Findings, item => item.Kind == FindingKind.LateBound && item.Target == target);
    }

    [Fact]
    public void WhatTheFrameworkPrescribesOrTheModelHandsOutIsNoFinding()
    {
        Assert.Empty(Walk("PrescribedModel").Findings);
    }

    [Fact]
    public void ALibraryBesideTheAssemblyIsWalked()
    {
        ClosureReport report = Walk("LibraryModel", "Parity.ModelClosure.Tests.");
        Assert.Contains("Parity.ModelClosure", report.Assemblies);
        Assert.Contains("Parity.ModelClosure.ClosureOptions", report.Types);
        Assert.DoesNotContain(report.Findings, item => item.Kind == FindingKind.Unresolved);
    }

    [Fact]
    public void AnAssemblyThatIsMissingIsAFinding()
    {
        string folder = Directory.CreateTempSubdirectory("model-closure-").FullName;
        try
        {
            string copy = Path.Combine(folder, Path.GetFileName(Assembly));
            File.Copy(Assembly, copy);
            using ClosureWalker walker = new(copy, ["System.Xml"]);
            Assert.Contains(
                walker.Walk("Parity.ModelClosure.Tests.LibraryModel").Findings,
                item => item.Kind == FindingKind.Unresolved && item.Target.EndsWith(", Parity.ModelClosure", StringComparison.Ordinal));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Fact]
    public void OnlyASignedLibraryIsTheFrameworks()
    {
        string folder = Directory.CreateTempSubdirectory("model-closure-").FullName;
        try
        {
            string copy = Path.Combine(folder, Path.GetFileName(Assembly));
            File.Copy(Assembly, copy);
            File.Copy(typeof(ClosureWalker).Assembly.Location, Path.Combine(folder, "System.Hidden.dll"));
            File.Copy(typeof(System.Reflection.Metadata.MetadataReader).Assembly.Location, Path.Combine(folder, "System.Real.dll"));
            using ClosureWalker walker = new(copy, ["System.Xml"]);
            Assert.NotNull(walker.Find("System.Hidden"));
            Assert.Null(walker.Find("System.Real"));
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }

    [Fact]
    public void AMissingRootIsNoResult()
    {
        Assert.Throws<ClosureException>(() => Walk("NoSuchModel"));
    }

    [Theory]
    [InlineData]
    [InlineData("--assembly", "a.dll", "--root", "A")]
    [InlineData("--assembly", "a.dll", "--root", "--forbid")]
    [InlineData("--assembly", "a.dll", "--root", "A", "--forbid", "System.Xml", "--allow")]
    [InlineData("--assembly", "a.dll", "--root", "A", "--forbid", "System.Xml", "--unknown", "x")]
    public void WrongOptionsAreRefused(params string[] args)
    {
        Assert.Throws<ClosureException>(() => ClosureOptions.Parse(args));
    }

    [Fact]
    public void TheExitStatusSaysWhatWasFound()
    {
        string[] forbid = ["--forbid", "System.Xml"];
        Assert.Equal(0, Program.Main(["--assembly", Assembly, "--root", Models + "CleanModel", .. forbid]));
        Assert.Equal(1, Program.Main(["--assembly", Assembly, "--root", Models + "DirectModel", .. forbid]));
        string[] hook = ["--assembly", Assembly, "--root", Models + "HookModel", .. forbid];
        Assert.Equal(1, Program.Main(hook));
        Assert.Equal(0, Program.Main([.. hook, "--allow", Models + "IStore"]));
        Assert.Equal(3, Program.Main(["--assembly", Assembly, "--root", Models + "NoSuchModel", .. forbid]));
        Assert.Equal(3, Program.Main(["--assembly", Assembly + ".missing", "--root", "A", .. forbid]));
    }

    private static ClosureReport Walk(string root, string space = Models)
    {
        using ClosureWalker walker = new(Assembly, ["System.Xml"]);
        return walker.Walk(space + root);
    }
}

internal sealed class LibraryModel
{
    public ClosureOptions? Options { get; set; }
}
