using System.Xml.Linq;
using Parity.Capture.Execution;
using Parity.Capture.Run;
using Parity.Capture.Staging;
using Parity.Cases;

namespace Parity.Tests;

/// <summary>
/// The tools on the project itself: its original, its case files and its characters. Every other test brings a
/// project of its own or needs only the adapter, so the harness's tests run without these by
/// <c>--filter "Side!=project"</c>.
/// </summary>
[Trait("Side", "project")]
public sealed class ProjectTests
{
    private readonly CaseFileLoader _loader = new(new ActionExpander(), new CharacterModeReader());

    [Fact]
    public void Guard_accepts_the_canonical_executable()
    {
        OriginalApp original = AppUnderTest.Original;

        Assert.Equal(original.Sha256, new CanonicalExecutableGuard(new FileHasher()).Verify(original.Executable, original.Sha256, "canonical executable"));
    }

    [Fact]
    public void The_projects_original_and_every_character_can_be_staged()
    {
        FileHasher hasher = new();
        CanonicalExecutableGuard guard = new(hasher);
        OriginalApp original = AppUnderTest.Original;
        string runs = Directory.CreateTempSubdirectory("parity-staging-").FullName;
        try
        {
            RunLayout layout = RunLayout.Create(runs, DateTimeOffset.UnixEpoch);
            IReadOnlyList<ParityCase> cases = _loader.Load(RepositoryPaths.CaseFile).Cases;

            StagedRun staged = new RunStager(hasher, guard, new SettingsOverlayApplier(hasher))
                .Stage(layout, RepositoryPaths.Project, original, original.Executable, null, cases);

            Assert.Equal(original.Sha256, staged.CanonicalSha256);
            Assert.Equal(cases.Count, staged.CharacterCopies.Count);
            foreach (string app in new[] { layout.CanonicalApp, layout.CandidateApp })
            {
                Assert.All(original.SupportFiles, name => Assert.True(Path.Exists(Path.Combine(app, name)), name));
                Assert.Equal(
                    File.ReadAllBytes(Path.Combine(RepositoryPaths.Project, RunStager.FixtureSettings, "optional-rules.xml")),
                    File.ReadAllBytes(Path.Combine(app, "settings", "optional-rules.xml")));
            }
        }
        finally
        {
            Directory.Delete(runs, recursive: true);
        }
    }

    [Fact]
    public void Repository_case_file_loads_every_fixture_with_its_declared_mode()
    {
        CaseSuite suite = _loader.Load(RepositoryPaths.CaseFile);

        Assert.Equal(3, suite.StartupDelaySeconds);
        Assert.Equal(300, suite.SettleMilliseconds);
        Assert.Equal(
            [
                "build-Diego_v_alpha2_by_bessgeor",
                "career-Шпала - карьера",
                "build-facemage_Sam",
                "career-facemage_Sam_career",
                "build-rigger",
                "career-rigger_career",
                "build-hacker4boegspriet",
                "build-technotest",
                "career-technotest - career",
                "career-test_adept",
                "build-spirit",
                "build-Skull Carver - precareer",
                "career-Skull Carver - career",
                "build-mage_karma_optional",
                "career-mage_optional_career",
                "build-technomancer_optional",
                "career-technomancer_optional_career",
                "career-rigger_optional_career",
                "build-ai_optional",
                "career-ai_optional_career",
            ],
            suite.Cases.Select(item => item.Name));
        Assert.Equal(20, Directory.GetFiles(RepositoryPaths.Fixtures, "*.chum").Length);
        Assert.Collection(
            suite.Cases.Take(2),
            build =>
            {
                Assert.Equal("build-Diego_v_alpha2_by_bessgeor", build.Name);
                Assert.Equal(CharacterMode.Build, build.Mode);
                Assert.Equal(46, build.Actions.Count);
                Assert.Equal(16, build.Actions.OfType<CaptureAction>().Count());
            },
            career =>
            {
                Assert.Equal("career-Шпала - карьера", career.Name);
                Assert.Equal(CharacterMode.Career, career.Mode);
                Assert.Equal(67, career.Actions.Count);
                Assert.Equal(23, career.Actions.OfType<CaptureAction>().Count());
            });
    }

    [Fact]
    public void Rich_scenario_file_loads_with_the_suite_timing_and_a_capture_before_each_acting_action()
    {
        CaseSuite suite = _loader.Load(RepositoryPaths.RichScenarioFile);
        CaseSuite characters = _loader.Load(RepositoryPaths.CaseFile);

        Assert.Equal(characters.StartupDelaySeconds, suite.StartupDelaySeconds);
        Assert.Equal(characters.SettleMilliseconds, suite.SettleMilliseconds);
        Assert.Equal(
            [
                "build-Diego_v_alpha2_by_bessgeor@edit-name",
                "build-Diego_v_alpha2_by_bessgeor@raise-body",
                "build-Diego_v_alpha2_by_bessgeor@add-gear",
                "build-Diego_v_alpha2_by_bessgeor@plugin-menu",
                "build-Diego_v_alpha2_by_bessgeor@save-reload",
                "career-facemage_Sam_career@save-reload",
            ],
            suite.Cases.Select(item => item.Name));
        Assert.All(suite.Cases, item => Assert.True(item.Acts, item.Name));
        Assert.All(characters.Cases, item => Assert.False(item.Acts, item.Name));
        IEnumerable<ParityAction> all = suite.Cases.SelectMany(item => item.Actions);
        Assert.Contains(all, action => action is SetValueAction);
        Assert.Contains(all, action => action is ClickAction);
        Assert.Contains(all, action => action is SelectItemAction);
        Assert.Contains(all, action => action is ContextMenuAction);
        foreach (ParityCase parityCase in suite.Cases)
        {
            for (int index = 0; index < parityCase.Actions.Count; index++)
            {
                if (parityCase.Actions[index] is not (SetValueAction or ClickAction or SelectItemAction))
                {
                    continue;
                }

                ParityAction? before = parityCase.Actions.Take(index).LastOrDefault(action => action is not (WaitAction or WaitForAction));
                Assert.True(before is CaptureAction, $"{parityCase.Name}: action {index} ({parityCase.Actions[index].Describe()}) follows no capture.");
            }
        }
    }

    [Fact]
    public void Fixtures_link_no_other_character_file()
    {
        foreach (string fixture in Directory.GetFiles(RepositoryPaths.Fixtures, "*.chum"))
        {
            XDocument document = XDocument.Load(fixture);
            Assert.All(
                document.Descendants().Where(element => element.Name.LocalName is "file" or "relative"),
                element => Assert.True(element.Value.Length == 0, $"{Path.GetFileName(fixture)} links {element.Value}"));
        }
    }

    [Fact]
    public void Includes_of_the_case_file_expand_in_order()
    {
        CaseSuite suite = _loader.Load(RepositoryPaths.CaseFile);
        IReadOnlyList<ParityAction> actions = suite.Cases[0].Actions;

        Assert.Equal(new CaptureAction("common"), actions[0]);
        Assert.Equal(new SelectTabAction("Skills", Optional: false), actions[1]);
        Assert.Equal(new SelectTabAction("Spells and Spirits", Optional: true), actions[7]);
        Assert.False(actions[7].Required);
        Assert.True(actions[8].Required);
        Assert.Equal("selectTab:Spells and Spirits", actions[7].Describe());
    }

    [Fact]
    public void A_career_character_the_app_saved_is_detected_as_career()
    {
        CharacterMode mode = new CharacterModeReader().Read(Path.Combine(RepositoryPaths.Fixtures, "Шпала - карьера.chum"));

        Assert.Equal(CharacterMode.Career, mode);
    }
}
