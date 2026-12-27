using Parity.Capture.Cache;
using Parity.Capture.Run;
using Parity.Capture.Staging;

namespace Parity.Tests;

/// <summary>
/// A project of its own in a temporary folder: an original with the files an app reads beside it, one character
/// and one case file. The names are the adapter's; the original is a text file, which no test starts.
/// </summary>
internal sealed class SampleProject : IDisposable
{
    public const string BuildCharacter = "<character><created>False</created></character>";

    public const string CareerCharacter = "<character><created>True</created></character>";

    public SampleProject()
    {
        string executable = Path.Combine(Root, "bin", AppUnderTest.FileName);
        Write(executable, "the original build");
        foreach (string name in AppUnderTest.Original.SupportFiles)
        {
            Write(Path.HasExtension(name) ? Path.Combine(Root, "bin", name) : Path.Combine(Root, "bin", name, "sub", "file.xml"), name);
        }

        Write(DefaultSettings, "<settings><name>default</name></settings>");
        Write(FixtureSettings, "<settings><name>optional</name></settings>");
        Write(Character, BuildCharacter);
        Write(
            Path.Combine(Root, "parity", "cases", "characters.json"),
            """
            {
              "startupDelaySeconds": 0, "settleMilliseconds": 0, "sequences": {},
              "buildActions": [{ "type": "capture", "name": "common" }],
              "careerActions": [{ "type": "capture", "name": "common" }],
              "characters": [{ "path": "../fixtures/characters/sample.chum", "mode": "build" }]
            }
            """);
        Original = AppUnderTest.Original with { Executable = executable, Sha256 = new FileHasher().Sha256(executable) };
    }

    public string Root { get; } = Directory.CreateTempSubdirectory("parity-project-").FullName;

    public OriginalApp Original { get; }

    public string Character => Path.Combine(Root, "parity", "fixtures", "characters", "sample.chum");

    public string SettingsFolder => Path.Combine(Root, "bin", "settings");

    public string DefaultSettings => Path.Combine(SettingsFolder, "default.xml");

    /// <summary>A settings file that a character names, which lies beside the characters.</summary>
    public string FixtureSettings => Path.Combine(Root, RunStager.FixtureSettings, "optional-rules.xml");

    /// <summary>The runner's options for this project.</summary>
    public IReadOnlyList<string> Options => [.. AppUnderTest.OptionsFor(Original), "--repo-root", Root];

    public void Dispose() => Directory.Delete(Root, recursive: true);

    private static void Write(string path, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }
}
