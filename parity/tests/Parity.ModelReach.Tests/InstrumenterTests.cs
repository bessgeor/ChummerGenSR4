using System.Reflection;
using System.Runtime.Loader;

namespace Parity.ModelReach.Tests;

public sealed class InstrumenterTests : IDisposable
{
    private static readonly string Library = Path.GetFileName(typeof(Sample).Assembly.Location);
    private static readonly string Probe =
        Path.Combine(AppContext.BaseDirectory, "Parity.ReachProbe.dll");

    private readonly string folder = Directory.CreateTempSubdirectory("model-reach-").FullName;

    public InstrumenterTests()
    {
        File.Copy(typeof(Sample).Assembly.Location, Copy);
        File.Copy(Probe, Path.Combine(folder, Path.GetFileName(Probe)));
    }

    private string Copy => Path.Combine(folder, Library);

    public void Dispose()
    {
        try
        {
            Directory.Delete(folder, recursive: true);
        }
        catch (UnauthorizedAccessException)
        {
            // Windows keeps a loaded library's file until the test program ends.
        }
    }

    [Fact]
    public void TheMethodsAndThePropertiesOfTheSourceAreListedApart()
    {
        MethodList list = Instrumenter.Instrument(Copy, Probe);
        Assert.Equal([".ctor", "Caught", "Fallback", "Unused", "get_Doubled"], Names(accessor: false));
        Assert.Equal(
            ["get_Amount", "get_Automatic", "set_Amount", "set_Automatic"],
            Names(accessor: true));

        IEnumerable<string> Names(bool accessor) => SampleMethods(list)
            .Where(item => item.Accessor == accessor)
            .Select(item => item.Name)
            .Order(StringComparer.Ordinal);
    }

    [Fact]
    public void AMethodIsListedWithItsParameters()
    {
        ListedMethod unused = SampleMethods(Instrumenter.Instrument(Copy, Probe))
            .Single(item => item.Name == "Unused");
        Assert.Equal("Parity.ModelReach.Tests.Sample", unused.Type);
        Assert.Equal("(Int32, String)", unused.Signature);
    }

    [Fact]
    public void ALibraryIsInstrumentedOnlyOnce()
    {
        Instrumenter.Instrument(Copy, Probe);
        Assert.Throws<ReachException>(() => Instrumenter.Instrument(Copy, Probe));
    }

    [Fact]
    public void AMissingLibraryIsASetupError()
    {
        string output = Path.Combine(folder, "methods.json");
        string[] args = ["--app", folder, "--library", "None.dll", "--output", output];
        Assert.Equal(3, Program.Main(args));
        Assert.False(File.Exists(output));
    }

    [Fact]
    public void TheMethodsThatRanAreNotedOnceAndTheLibraryWorksAsBefore()
    {
        MethodList list = Instrumenter.Instrument(Copy, Probe);
        AssemblyLoadContext context = new("instrumented");
        // The library's own references are the ones of this program, except for the probe.
        context.Resolving += (_, name) =>
            name.Name == "Parity.ReachProbe"
                ? context.LoadFromAssemblyPath(Path.Combine(folder, "Parity.ReachProbe.dll"))
                : null;
        Type sample = context.LoadFromAssemblyPath(Copy).GetType(typeof(Sample).FullName!)!;
        MethodInfo caught = sample.GetMethod("Caught")!;
        string notes = Path.Combine(AppContext.BaseDirectory, "reach");
        HashSet<string> before = Directory.Exists(notes) ? [.. Directory.GetFiles(notes)] : [];

        Assert.Equal(5, caught.Invoke(null, ["none"]));
        Assert.Equal(5, caught.Invoke(null, ["none"]));

        string file = Assert.Single(Directory.GetFiles(notes), path => !before.Contains(path));
        using FileStream stream = new(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using StreamReader reader = new(stream);
        string[] lines = reader.ReadToEnd()
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(Environment.CommandLine, lines[0]);
        IEnumerable<string> ran = lines[1..].Select(id => list.Methods[int.Parse(id, null)].Name);
        Assert.Equal(["Caught", "Fallback"], ran);
    }

    private static IEnumerable<ListedMethod> SampleMethods(MethodList list) =>
        list.Methods.Where(item => item.Type == typeof(Sample).FullName);
}
