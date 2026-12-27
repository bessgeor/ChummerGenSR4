using System.Text.RegularExpressions;
using Parity.Capture.Cache;
using Parity.Capture.Execution;
using Parity.Capture.Run;
using Parity.Capture.Staging;
using Parity.Capture.Timing;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Tests.Fakes;

namespace Parity.Tests;

/// <summary>Staging reads the real canonical <c>bin/</c> (never writes it) and stages into a temporary run folder.</summary>
public sealed class StagingTests : IDisposable
{
    private static readonly OriginalApp Original = AppUnderTest.Original;

    private readonly string _directory = Directory.CreateTempSubdirectory("parity-staging-").FullName;
    private readonly FileHasher _hasher = new();

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Fact]
    public void Guard_accepts_the_canonical_executable()
    {
        Assert.Equal(Original.Sha256, new CanonicalExecutableGuard(_hasher).Verify(Original.Executable, Original.Sha256, "canonical executable"));
    }

    [Theory]
    [InlineData("AGENTS.md")]
    [InlineData("parity/scripts/build-candidate.mjs")]
    public void Every_copy_of_the_pinned_hash_is_the_same(string file)
    {
        string text = File.ReadAllText(Path.Combine(RepositoryPaths.Root, file));

        Assert.Equal(
            [Original.Sha256],
            Regex.Matches(text, "\\b[0-9a-f]{64}\\b").Select(match => match.Value).Distinct());
    }

    [Fact]
    public void Guard_rejects_any_other_file()
    {
        string other = Path.Combine(_directory, AppUnderTest.FileName);
        File.WriteAllText(other, "not the canonical build");

        SetupException error = Assert.Throws<SetupException>(() => new CanonicalExecutableGuard(_hasher).Verify(other, Original.Sha256, "canonical executable"));
        Assert.Contains("expected the canonical", error.Message);
    }

    [Fact]
    public void Stage_copies_both_apps_with_canonical_support_files_and_the_fixtures()
    {
        RunLayout layout = Layout();
        string candidate = Candidate();
        ParityCase parityCase = FixtureCase();

        StagedRun staged = Stager().Stage(layout, RepositoryPaths.Root, Original, candidate, null, [parityCase]);

        Assert.Equal(Original.Sha256, staged.CanonicalSha256);
        Assert.Equal(_hasher.Sha256(candidate), staged.CandidateSha256);
        Assert.Null(staged.Overlay);
        foreach (string app in new[] { layout.CanonicalApp, layout.CandidateApp })
        {
            Assert.True(File.Exists(Path.Combine(app, AppUnderTest.FileName)));
            Assert.NotEmpty(Original.SupportFiles);
            Assert.All(Original.SupportFiles, name => Assert.True(Path.Exists(Path.Combine(app, name)), name));
            Assert.Equal(
                File.ReadAllBytes(Path.Combine(RepositoryPaths.Root, "bin", "settings", "default.xml")),
                File.ReadAllBytes(Path.Combine(app, "settings", "default.xml")));
            Assert.Equal(
                File.ReadAllBytes(Path.Combine(RepositoryPaths.Root, RunStager.FixtureSettings, "optional-rules.xml")),
                File.ReadAllBytes(Path.Combine(app, "settings", "optional-rules.xml")));
        }

        Assert.True(File.Exists(Path.Combine(layout.CandidateApp, "helper.dll")));
        CharacterCopy copy = staged.CharacterCopies[parityCase.Name];
        Assert.Equal(copy.Canonical, copy.Candidate);
        Assert.Equal(File.ReadAllBytes(parityCase.CharacterPath), File.ReadAllBytes(copy.Canonical));
        Assert.StartsWith(layout.Characters, copy.Canonical);
    }

    [Fact]
    public void A_support_file_the_canonical_app_lacks_is_a_setup_error()
    {
        SetupException error = Assert.Throws<SetupException>(() => Stager().Stage(
            Layout(), RepositoryPaths.Root, Original with { SupportFiles = ["nothing-there"] }, Candidate(), null, [FixtureCase()]));
        Assert.Contains("nothing-there", error.Message);
    }

    [Fact]
    public void A_case_that_saves_gets_a_copy_per_side()
    {
        ParityCase reading = FixtureCase();
        ParityCase saving = reading with { Name = $"{reading.Name}@round-trip", Actions = [new SaveReloadAction(), new CaptureAction("reloaded")] };
        RunLayout layout = Layout();

        StagedRun staged = Stager().Stage(layout, RepositoryPaths.Root, Original, Candidate(), null, [reading, saving]);

        CharacterCopy copy = staged.CharacterCopies[saving.Name];
        Assert.Equal(layout.CharacterCopy(saving.Name, RunLayout.CanonicalSide, saving.CharacterFile), copy.Canonical);
        Assert.Equal(layout.CharacterCopy(saving.Name, RunLayout.CandidateSide, saving.CharacterFile), copy.Candidate);
        Assert.All([copy.Canonical, copy.Candidate], path => Assert.Equal(File.ReadAllBytes(saving.CharacterPath), File.ReadAllBytes(path)));
        Assert.Equal(staged.CharacterCopies[reading.Name].Canonical, staged.CharacterCopies[reading.Name].Candidate);
        Assert.True(saving.Acts);
        Assert.False(reading.Acts);
    }

    [Theory]
    [InlineData("click")]
    [InlineData("setValue")]
    [InlineData("selectItem")]
    [InlineData("contextMenu")]
    [InlineData("answerMessageBox")]
    public void A_case_with_any_acting_action_gets_a_copy_per_side(string type)
    {
        ParityAction acting = type switch
        {
            "click" => new ClickAction("cmdAddGear"),
            "setValue" => new SetValueAction("txtCharacterName", "Example"),
            "selectItem" => new SelectItemAction("treGear", "Commlink"),
            "contextMenu" => new ContextMenuAction("treGear", "Add as Plugin"),
            _ => new AnswerMessageBoxAction(MessageBoxButtonRole.Yes),
        };
        ParityCase reading = FixtureCase();
        ParityCase acts = reading with { Name = $"{reading.Name}@acts", Actions = [new CaptureAction("before"), acting, new CaptureAction("after")] };
        ParityCase waits = reading with { Name = $"{reading.Name}@waits", Actions = [new SelectTabAction("Skills", Optional: false), new WaitForAction("Active Skills"), new WaitAction(5), new CaptureAction("skills")] };
        RunLayout layout = Layout();

        StagedRun staged = Stager().Stage(layout, RepositoryPaths.Root, Original, Candidate(), null, [acts, waits]);

        CharacterCopy copy = staged.CharacterCopies[acts.Name];
        Assert.NotEqual(copy.Canonical, copy.Candidate);
        Assert.Equal(layout.CharacterCopy(acts.Name, RunLayout.CanonicalSide, acts.CharacterFile), copy.Canonical);
        Assert.Equal(layout.CharacterCopy(acts.Name, RunLayout.CandidateSide, acts.CharacterFile), copy.Candidate);
        Assert.All([copy.Canonical, copy.Candidate], path => Assert.Equal(File.ReadAllBytes(acts.CharacterPath), File.ReadAllBytes(path)));
        Assert.Equal(staged.CharacterCopies[waits.Name].Canonical, staged.CharacterCopies[waits.Name].Candidate);
        Assert.True(acts.Acts);
        Assert.False(waits.Acts);
    }

    [Fact]
    public void The_sides_of_a_clicking_case_write_to_their_own_copies()
    {
        ParityCase reading = FixtureCase();
        ParityCase clicking = reading with { Name = $"{reading.Name}@click", Actions = [new CaptureAction("before"), new ClickAction("cmdSave")] };
        RunLayout layout = Layout();
        StagedRun staged = Stager().Stage(layout, RepositoryPaths.Root, Original, Candidate(), null, [clicking]);
        ScriptedUiDriver driver = new() { ClickWritesTheCharacter = true };
        CaseRunner runner = new(
            new SideExecutor(driver), new CountedRest(),
            new VisualResultBuilder(new PixelComparer()),
            new TimingRecorder(),
            new CacheKeyBuilder(_hasher),
            new CanonicalCaptureCache(_hasher));
        byte[] fixture = File.ReadAllBytes(clicking.CharacterPath);

        CaseRun run = runner.Run(clicking, layout, staged, new UiTiming(TimeSpan.Zero, TimeSpan.Zero), null, 0.00004, null, uiTrees: false);

        Assert.False(run.Canonical.Failed);
        Assert.False(run.Candidate.Failed);
        CharacterCopy copy = staged.CharacterCopies[clicking.Name];
        Assert.Equal([.. fixture, .. System.Text.Encoding.UTF8.GetBytes($"<!-- {staged.CanonicalExecutable} -->")], File.ReadAllBytes(copy.Canonical));
        Assert.Equal([.. fixture, .. System.Text.Encoding.UTF8.GetBytes($"<!-- {staged.CandidateExecutable} -->")], File.ReadAllBytes(copy.Candidate));
        Assert.Equal(fixture, File.ReadAllBytes(clicking.CharacterPath));
    }

    [Fact]
    public void Overlay_replaces_staged_settings_only()
    {
        string overlay = Path.Combine(_directory, "overlay");
        Directory.CreateDirectory(Path.Combine(overlay, "settings"));
        File.WriteAllText(Path.Combine(overlay, "settings", "default.xml"), "<settings />");
        File.WriteAllText(Path.Combine(overlay, "settings", "extra.xml"), "<settings />");
        byte[] repositorySettings = File.ReadAllBytes(Path.Combine(RepositoryPaths.Root, "bin", "settings", "default.xml"));
        RunLayout layout = Layout();

        StagedRun staged = Stager().Stage(layout, RepositoryPaths.Root, Original, Candidate(), overlay, [FixtureCase()]);

        Assert.NotNull(staged.Overlay);
        Assert.Equal(
            [("settings/default.xml", true), ("settings/extra.xml", false)],
            staged.Overlay.Select(file => (file.RelativePath, file.Replaced)));
        Assert.Equal(_hasher.Sha256(Path.Combine(overlay, "settings", "default.xml")), staged.Overlay[0].Sha256);
        Assert.Equal("<settings />", File.ReadAllText(Path.Combine(layout.CanonicalApp, "settings", "default.xml")));
        Assert.Equal("<settings />", File.ReadAllText(Path.Combine(layout.CandidateApp, "settings", "default.xml")));
        Assert.Equal(repositorySettings, File.ReadAllBytes(Path.Combine(RepositoryPaths.Root, "bin", "settings", "default.xml")));
    }

    [Fact]
    public void Overlay_that_replaces_the_executable_fails_the_canonical_check()
    {
        string overlay = Path.Combine(_directory, "overlay");
        Directory.CreateDirectory(overlay);
        File.WriteAllText(Path.Combine(overlay, AppUnderTest.FileName), "not the canonical build");

        SetupException error = Assert.Throws<SetupException>(
            () => Stager().Stage(Layout(), RepositoryPaths.Root, Original, Candidate(), overlay, [FixtureCase()]));
        Assert.Contains("staged canonical executable", error.Message);
    }

    [Fact]
    public void Fixtures_with_the_same_file_name_are_staged_apart()
    {
        ParityCase build = FixtureCase();
        ParityCase career = build with { Name = "career-Diego_v_alpha2_by_bessgeor", Mode = CharacterMode.Career };

        StagedRun staged = Stager().Stage(Layout(), RepositoryPaths.Root, Original, Candidate(), null, [build, career]);

        Assert.NotEqual(staged.CharacterCopies[build.Name].Canonical, staged.CharacterCopies[career.Name].Canonical);
        Assert.All(staged.CharacterCopies.Values, copy => Assert.Equal(build.CharacterFile, Path.GetFileName(copy.Canonical)));
        Assert.All(staged.CharacterCopies.Values, copy => Assert.True(File.Exists(copy.Canonical)));
    }

    [Fact]
    public void Overlay_inside_the_repository_outside_out_is_rejected()
    {
        string trackedFolder = Path.Combine(RepositoryPaths.Root, "bin", "settings");

        SetupException error = Assert.Throws<SetupException>(
            () => Stager().Stage(Layout(), RepositoryPaths.Root, Original, Candidate(), trackedFolder, [FixtureCase()]));
        Assert.Contains("outside the repository or under out/", error.Message);
    }

    [Fact]
    public void Missing_candidate_is_a_setup_error()
    {
        SetupException error = Assert.Throws<SetupException>(
            () => Stager().Stage(Layout(), RepositoryPaths.Root, Original, Path.Combine(_directory, "none.exe"), null, [FixtureCase()]));
        Assert.Contains("npm run build:candidate", error.Message);
    }

    [Fact]
    public void Capture_paths_are_inside_the_run_and_relative_paths_use_slashes()
    {
        RunLayout layout = Layout();
        string path = layout.CapturePath("career-Шпала - карьера", RunLayout.CandidateSide, "street-gear-armor");

        Assert.Equal("captures/career-Шпала - карьера/candidate/street-gear-armor.png", layout.Relative(path));
    }

    private RunLayout Layout() => RunLayout.Create(Path.Combine(_directory, "runs"), DateTimeOffset.UnixEpoch);

    private RunStager Stager() => new(_hasher, new CanonicalExecutableGuard(_hasher), new SettingsOverlayApplier(_hasher));

    private string Candidate()
    {
        string folder = Path.Combine(_directory, "candidate");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, AppUnderTest.FileName), "candidate build");
        File.WriteAllText(Path.Combine(folder, "helper.dll"), "dependency");
        return Path.Combine(folder, AppUnderTest.FileName);
    }

    private static ParityCase FixtureCase()
    {
        string path = Path.Combine(RepositoryPaths.Fixtures, "Diego_v_alpha2_by_bessgeor.chum");
        return new ParityCase("build-Diego_v_alpha2_by_bessgeor", Path.GetFileName(path), path, CharacterMode.Build, [new CaptureAction("common")]);
    }
}
