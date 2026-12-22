using Parity.Capture.Cache;
using Parity.Capture.Execution;
using Parity.Capture.Run;
using Parity.Capture.Staging;
using Parity.Capture.Timing;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Tests.Fakes;
using CharacterMode = Parity.Cases.CharacterMode;

namespace Parity.Tests;

public sealed class InterruptedSideTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("parity-interrupted-").FullName;
    private readonly ScriptedUiDriver _driver = new();
    private readonly CountedRest _rest = new();
    private readonly TimingRecorder _timing = new();
    private readonly RunLayout _layout;
    private readonly ParityCase _case;
    private readonly CharacterCopy _copies;

    public InterruptedSideTests()
    {
        _layout = new RunLayout("test-run", Path.Combine(_root, "run"));
        string fixture = Path.Combine(_root, "test.chum");
        File.WriteAllText(fixture, "<character />");
        _case = new ParityCase("build-test", "test.chum", fixture, CharacterMode.Build,
            [new CaptureAction("common"), new ClickAction("cmdSave"), new CaptureAction("after")]);
        _copies = new CharacterCopy(Path.Combine(_root, "canonical.chum"), Path.Combine(_root, "candidate.chum"));
        File.Copy(fixture, _copies.Canonical);
        File.Copy(fixture, _copies.Candidate);
    }

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void A_side_the_pointer_stopped_runs_again_from_the_original_character_and_says_so()
    {
        _driver.ClickWritesTheCharacter = true;
        _driver.PointerMovesAtCaptures.Add(4);

        CaseRun run = Run();

        Assert.False(run.Canonical.Failed || run.Candidate.Failed);
        Assert.Empty(run.Canonical.Interruptions);
        Assert.Equal(["action 2 (capture:after): pointer: scripted pointer move"], run.Candidate.Interruptions);
        Assert.Equal(["after", "common"], run.Candidate.Captures.Keys.Order());
        Assert.Equal(1, _rest.Waits);
        Assert.Single(File.ReadAllText(_copies.Candidate).Split("<!--").Skip(1));
        Assert.Equal(2, _timing.Build("test-run").Sides.Count);
    }

    [Fact]
    public void A_side_the_pointer_stops_every_time_fails_and_leaves_no_capture_of_an_earlier_run()
    {
        foreach (int capture in new[] { 4, 5, 6, 7 })
        {
            _driver.PointerMovesAtCaptures.Add(capture);
        }

        CaseRun run = Run();

        Assert.True(run.Candidate.Failed);
        Assert.Equal(CaseRunner.MaximumRepeats, run.Candidate.Interruptions.Count);
        Assert.Equal("action 0 (capture:common): pointer: scripted pointer move", run.Candidate.Failure);
        Assert.False(File.Exists(_layout.CapturePath(_case.Name, RunLayout.CandidateSide, "common")));
    }

    [Fact]
    public void A_side_runs_again_when_another_program_held_the_foreground_but_not_when_the_app_did()
    {
        _driver.ActivationFailures.Enqueue(new WindowActivationException("scripted browser", causedByApp: false));
        _driver.ActivationFailures.Enqueue(new WindowActivationException("scripted dialog", causedByApp: true));

        CaseRun run = Run();

        Assert.Equal(["action 0 (capture:common): window-activation: scripted browser"], run.Canonical.Interruptions);
        Assert.Equal("action 0 (capture:common): window-activation: scripted dialog", run.Canonical.Failure);
        Assert.False(run.Candidate.Failed);
        Assert.Empty(run.Candidate.Interruptions);
    }

    [Fact]
    public void Another_failure_is_not_repeated()
    {
        _driver.MissingControls.Add("cmdSave");

        CaseRun run = Run();

        Assert.True(run.Canonical.Failed && run.Candidate.Failed);
        Assert.Empty(run.Canonical.Interruptions);
        Assert.Equal(2, _driver.Calls.Count(call => call.StartsWith("launch:", StringComparison.Ordinal)));
        Assert.Equal(0, _rest.Waits);
    }

    private CaseRun Run()
    {
        StagedRun staged = new(
            Path.Combine(_root, "canonical.exe"), CanonicalExecutableGuard.PinnedSha256, Path.Combine(_root, "candidate.exe"), new string('1', 64), null,
            new Dictionary<string, CharacterCopy> { [_case.Name] = _copies });
        FileHasher hasher = new();
        CaseRunner runner = new(
            new SideExecutor(_driver), _rest, new VisualResultBuilder(new PixelComparer()), _timing, new CacheKeyBuilder(hasher), new CanonicalCaptureCache(hasher));
        return runner.Run(_case, _layout, staged, new UiTiming(TimeSpan.Zero, TimeSpan.Zero), null, 0.00004, null, uiTrees: false);
    }
}
