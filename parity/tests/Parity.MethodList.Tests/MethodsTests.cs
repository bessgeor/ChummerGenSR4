using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Emit;

namespace Parity.MethodList.Tests;

public sealed class MethodsTests : IDisposable
{
    private const string Forms = "namespace System.Windows.Forms { public class Form { } } ";

    private readonly string folder = Directory.CreateTempSubdirectory("method-list-").FullName;

    public void Dispose() => Directory.Delete(folder, recursive: true);

    [Fact]
    public void MethodsAreNamedWithTheirTypeAndParameters() =>
        Assert.Equal(
            [new("App.dll", "N.A.B(Int32, String)", false), new("App.dll", "N.A/C.D()", false)],
            Listed("namespace N; class A { void B(int c, string d) { } class C { void D() { } } }"));

    [Fact]
    public void PropertiesThatOnlyHoldAValueAndEmptyConstructorsDoNotCount() =>
        Assert.Equal(
            ["A.get_D()", "E..ctor()"],
            Names("class A { int B { get; set; } int c; int C { get => c; set => c = value; } "
                + "int D => 3; } class E { int f = 3; }"));

    [Fact]
    public void WhatTheCompilerWroteDoesNotCount() =>
        Assert.Equal(
            ["A.B(Int32)", "A.C()"],
            Names("class A { System.Func<int> B(int d) { return () => d; } "
                + "System.Collections.Generic.IEnumerable<int> C() { yield return 1; } }"));

    [Theory]
    [InlineData("object B() => new System.Windows.Forms.Form();")]
    [InlineData("void B(System.Windows.Forms.Form c) { }")]
    [InlineData("System.Func<object> B() => () => new System.Windows.Forms.Form();")]
    [InlineData("System.Func<object> B(int c) => () => c + \"\" + new System.Windows.Forms.Form();")]
    [InlineData("System.Collections.Generic.IEnumerable<object> B() "
        + "{ yield return new System.Windows.Forms.Form(); }")]
    [InlineData("async System.Threading.Tasks.Task<object> B() "
        + "{ await System.Threading.Tasks.Task.Yield(); return new System.Windows.Forms.Form(); }")]
    public void AMethodThatNamesWindowsIsMarked(string method)
    {
        List<ListedMethod> listed = Listed($"{Forms} class A {{ {method} int Other() => 1; }}");
        Assert.Equal([true, false], listed.Select(item => item.IsWindow));
    }

    [Fact]
    public void EveryMethodOfAWindowIsMarked()
    {
        List<ListedMethod> listed = Listed(
            Forms + "class Own : System.Windows.Forms.Form { class In { int A() => 1; } } "
                + "class Last : Own { int B() => 1; } class None { int C() => 1; }");
        Assert.Equal(
            ["Last.B()", "Own/In.A()"],
            listed.Where(item => item.IsWindow).Select(item => item.Method).Order());
    }

    [Fact]
    public void AMissingLibraryIsASetupError()
    {
        string output = Path.Combine(folder, "list.json");
        Assert.Equal(3, Program.Main([output, Path.Combine(folder, "None.dll")]));
        Assert.Equal(3, Program.Main([output]));
        Assert.False(File.Exists(output));
    }

    private IEnumerable<string> Names(string source) => Listed(source).Select(item => item.Method);

    private List<ListedMethod> Listed(string source)
    {
        string path = Path.Combine(folder, "App.dll");
        string platform = (string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!;
        CSharpCompilation compilation = CSharpCompilation.Create(
            "App",
            [CSharpSyntaxTree.ParseText(source)],
            platform.Split(Path.PathSeparator).Select(item => MetadataReference.CreateFromFile(item)),
            new CSharpCompilationOptions(
                OutputKind.DynamicallyLinkedLibrary,
                optimizationLevel: OptimizationLevel.Release));
        EmitResult result = compilation.Emit(path);
        Assert.True(result.Success, string.Join("\n", result.Diagnostics));
        return Methods.Of(path);
    }
}
