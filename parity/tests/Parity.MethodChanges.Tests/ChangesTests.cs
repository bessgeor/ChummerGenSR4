using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Emit;

namespace Parity.MethodChanges.Tests;

public sealed class ChangesTests : IDisposable
{
    private readonly string folder = Directory.CreateTempSubdirectory("method-changes-").FullName;

    public void Dispose() => Directory.Delete(folder, recursive: true);

    [Fact]
    public void TheSameSourceHasNoChange()
    {
        const string source = "class A { int B(int c) => c + 1; }";
        Assert.Empty(Between(source, source));
    }

    [Fact]
    public void NewAndChangedMethodsAreNamedWithTheirParameters()
    {
        List<ChangedMethod> changed = Between(
            "namespace N; class A { int B(int c, string d) => c + 1; int Same() => 3; }",
            "namespace N; class A { int B(int c, string d) => c + 2; int Same() => 3; void New() { } }");
        Assert.Equal(
            [new("App.dll", "N.A.B(Int32, String)", false, false), new("App.dll", "N.A.New()", true, false)],
            changed);
    }

    [Fact]
    public void AMethodThatMovesToAnotherClassIsNew()
    {
        List<ChangedMethod> changed = Between(
            "class A { int B() => 1; } class C { }",
            "class A { } class C { int B() => 1; }");
        Assert.Equal([new("App.dll", "C.B()", true, false)], changed);
    }

    [Fact]
    public void AMethodThatMovesFromOneFileToAnotherIsNoChange()
    {
        string one = Compiled("class A { int B() => 1; }");
        string other = Compiled("class C { int D() => 1; }");
        Assert.Empty(Changes.Between([one, other], [other, one]));
        Assert.Equal(["A.B()"], Changes.Between([other], [other, one]).Select(item => item.Method));
    }

    [Fact]
    public void PropertiesThatOnlyHoldAValueAndEmptyConstructorsDoNotCount()
    {
        List<ChangedMethod> changed = Between(
            "class A { }",
            "class A { int B { get; set; } int c; int C { get => c; set => c = value; } } "
                + "class D { int E => 3; }");
        Assert.Equal([new("App.dll", "D.get_E()", true, false)], changed);
    }

    [Theory]
    [InlineData("System.Linq.Enumerable.Range(0, 3).Select(item => item + d)")]
    [InlineData("System.Linq.Enumerable.Range(0, 3).Select(item => item + 1)")]
    public void ALambdaBelongsToItsMethod(string lambda)
    {
        string One(string text) =>
            $"using System.Linq; class A {{ {text} object B(int d) => {lambda}; }}";
        Assert.Empty(Between(One(""), One("")));
        // The method before it moves the numbers of the lambdas after it.
        const string another = "System.Func<int, int> First(int e) => item => item * e;";
        Assert.Equal([new("App.dll", "A.First(Int32)", true, false)], Between(One(""), One(another)));
        ChangedMethod changed = Assert.Single(
            Between(One(another), One(another).Replace("item + ", "item - ", StringComparison.Ordinal)));
        Assert.Equal("A.B(Int32)", changed.Method);
    }

    [Theory]
    [InlineData("System.Collections.Generic.IEnumerable<int> B() { yield return 1; }")]
    [InlineData("async System.Threading.Tasks.Task<int> B() { await C(); return 1; }")]
    [InlineData("int B() { return Own(); int Own() => 1; }")]
    public void WhatTheCompilerMakesOfAMethodBelongsToIt(string method)
    {
        const string other = "System.Threading.Tasks.Task C() => null!;";
        const string first = "System.Collections.Generic.IEnumerable<int> First() { yield break; }";
        string before = $"class A {{ {other} {method} }}";
        Assert.Equal(
            [new("App.dll", "A.First()", true, false)],
            Between(before, $"class A {{ {other} {first} {method} }}"));
        Assert.Equal(
            [new("App.dll", "A.B()", false, false)],
            Between(before, before.Replace("1;", "2;", StringComparison.Ordinal)));
    }

    [Fact]
    public void CodeOfWindowsIsMarked()
    {
        const string forms = "namespace System.Windows.Forms { public class Form { public Form(int a) { } } } ";
        List<ChangedMethod> changed = Between(
            forms,
            forms + "class Own(int a) : System.Windows.Forms.Form(a) { class In { int A() => 1; } } "
                + "class Last() : Own(3) { int B() => 1; } "
                + "class Uses { object C() => new System.Windows.Forms.Form(1); int D() => 1; }");
        Assert.Equal(["Uses.D()"], changed.Where(item => !item.IsWindow).Select(item => item.Method));
        Assert.Contains("Last.B()", changed.Select(item => item.Method));
        Assert.Contains("Own/In.A()", changed.Select(item => item.Method));
    }

    [Fact]
    public void AMissingLibraryIsASetupError()
    {
        string output = Path.Combine(folder, "list.json");
        Assert.Equal(3, Program.Main([folder, folder, output, "None.dll"]));
        Assert.False(File.Exists(output));
    }

    private List<ChangedMethod> Between(string before, string after) =>
        Changes.Between([Compiled(before)], [Compiled(after)]);

    private string Compiled(string source)
    {
        string own = Directory.CreateDirectory(Path.Combine(folder, $"{Guid.NewGuid()}")).FullName;
        string path = Path.Combine(own, "App.dll");
        string platform = (string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!;
        CSharpCompilation compilation = CSharpCompilation.Create(
            "Compared",
            [CSharpSyntaxTree.ParseText(source)],
            platform.Split(Path.PathSeparator).Select(item => MetadataReference.CreateFromFile(item)),
            new CSharpCompilationOptions(
                OutputKind.DynamicallyLinkedLibrary,
                optimizationLevel: OptimizationLevel.Release));
        EmitResult result = compilation.Emit(path);
        Assert.True(result.Success, string.Join("\n", result.Diagnostics));
        return path;
    }
}
