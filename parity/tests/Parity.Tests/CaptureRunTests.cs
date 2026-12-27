using Microsoft.Extensions.DependencyInjection;
using Parity.Capture.Cache;
using Parity.Capture.Execution;
using Parity.Capture.Run;
using Parity.Capture.Staging;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.CaptureSummary;
using CaptureResult = Parity.Contracts.CaptureResults.CaptureResult;
using CoverageTotals = Parity.Contracts.ExecutionCoverage.CoverageTotals;
using ExecutionCoverage = Parity.Contracts.ExecutionCoverage.ExecutionCoverage;
using ResultReason = Parity.Contracts.CaptureResults.ResultReason;

namespace Parity.Tests;

public sealed class CaptureRunTests
{
    [Fact]
    public void Options_have_repository_defaults()
    {
        CaptureOptions options = new CaptureOptionsParser().Parse([]);

        Assert.Equal(Path.Combine("parity", "cases", "characters.json"), options.CaseFile);
        Assert.Equal(0, options.Threshold);
        Assert.Null(options.SettingsOverlay);
    }

    [Fact]
    public void Options_say_what_the_app_under_test_is()
    {
        CaptureOptions options = new CaptureOptionsParser().Parse(["--repo-root", RepositoryPaths.Project, .. AppUnderTest.Options]);

        Assert.Equal(AppUnderTest.Original.Executable, options.Original().Executable);
        Assert.Equal(AppUnderTest.Original.Sha256, options.Original().Sha256);
        Assert.Equal(AppUnderTest.Original.SupportFiles, options.Original().SupportFiles);
        Assert.Equal(AppUnderTest.Registry.Key, options.Registry().Key);
        Assert.Equal(AppUnderTest.Registry.NotOptions, options.Registry().NotOptions);
        Assert.Equal(Path.Combine("out", "candidate", "bin", AppUnderTest.FileName), options.Candidate());
        Assert.Equal("other.exe", (options with { CandidateExecutable = "other.exe" }).Candidate());
    }

    [Theory]
    [InlineData("--canonical-exe")]
    [InlineData("--canonical-sha256")]
    [InlineData("--app-registry-key")]
    public void A_run_that_lacks_what_the_app_is_is_a_setup_error(string missing)
    {
        string runs = Directory.CreateTempSubdirectory("parity-runs-").FullName;
        try
        {
            using SampleProject project = new();
            List<string> options = [.. project.Options];
            options.RemoveRange(options.IndexOf(missing), 2);
            using ServiceProvider services = Parity.Capture.Program.BuildServices();

            int exitCode = services.GetRequiredService<CaptureRun>().Execute(["--runs-dir", runs, .. options]);

            Assert.Equal(3, exitCode);
            Assert.Empty(Directory.GetFileSystemEntries(runs));
        }
        finally
        {
            Directory.Delete(runs, recursive: true);
        }
    }

    [Fact]
    public void Options_parse_lists_and_values()
    {
        CaptureOptions options = new CaptureOptionsParser().Parse(
            ["--case", "Diego_v_alpha2_by_bessgeor, career-x", "--capture", "common", "--capture", "skills", "--threshold", "0.5", "--settings-overlay", "out/overlay"]);

        Assert.Equal(["Diego_v_alpha2_by_bessgeor", "career-x"], options.Cases);
        Assert.Equal(["common", "skills"], options.Captures);
        Assert.Equal(0.5, options.Threshold);
        Assert.Equal("out/overlay", options.SettingsOverlay);
        Assert.False(options.UiTree);
        Assert.True(new CaptureOptionsParser().Parse(["--ui-tree"]).UiTree);
    }

    [Theory]
    [InlineData("--unknown")]
    [InlineData("--case")]
    [InlineData("--threshold", "2")]
    [InlineData("--capture", "--case")]
    [InlineData("--run-folder-file")]
    [InlineData("--canonical-sha256", "9ff3")]
    [InlineData("--support-files", "data,../outside")]
    [InlineData("--support-files", "data/gear.xml")]
    [InlineData("--environment-fingerprint-file")]
    public void Invalid_options_are_rejected(params string[] args)
    {
        Assert.Throws<ArgumentException>(() => new CaptureOptionsParser().Parse(args));
    }

    [Fact]
    public void Run_folder_file_receives_the_run_folder()
    {
        string runs = Directory.CreateTempSubdirectory("parity-runs-").FullName;
        try
        {
            using SampleProject project = new();
            string runFolderFile = Path.Combine(runs, "run-folder.txt");
            using ServiceProvider services = Parity.Capture.Program.BuildServices();

            // A missing candidate stops the run after its folder exists, before any app starts.
            int exitCode = services.GetRequiredService<CaptureRun>().Execute(
                [.. project.Options, "--runs-dir", runs, "--run-folder-file", runFolderFile, "--candidate-exe", Path.Combine(runs, "missing.exe")]);

            Assert.Equal(3, exitCode);
            string runFolder = File.ReadAllText(runFolderFile);
            Assert.Equal(runs, Path.GetDirectoryName(runFolder));
            Assert.True(File.Exists(Path.Combine(runFolder, "summary.json")));
        }
        finally
        {
            Directory.Delete(runs, recursive: true);
        }
    }

    [Fact]
    public void Environment_fingerprint_file_receives_the_environment_fingerprint_and_no_case_runs()
    {
        string runs = Directory.CreateTempSubdirectory("parity-environment-").FullName;
        try
        {
            using SampleProject project = new();
            string file = Path.Combine(runs, "environment.txt");
            using ServiceProvider services = Parity.Capture.Program.BuildServices();

            int exitCode = services.GetRequiredService<CaptureRun>().Execute([.. project.Options, "--runs-dir", runs, "--environment-fingerprint-file", file]);

            Assert.Equal(0, exitCode);
            string fingerprint = File.ReadAllText(file).Trim();
            Assert.Matches("^[0-9a-f]{64}$", fingerprint);
            Assert.Equal([file], Directory.GetFileSystemEntries(runs));
            Assert.Equal(new CacheEnvironment(["a", "b"]).Fingerprint(), new CacheEnvironment(["a", "b"]).Fingerprint());
            Assert.NotEqual(new CacheEnvironment(["a", "b"]).Fingerprint(), new CacheEnvironment(["a", "c"]).Fingerprint());
        }
        finally
        {
            Directory.Delete(runs, recursive: true);
        }
    }

    [Fact]
    public void Execution_failure_wins_over_visual_results()
    {
        CaseRun failed = Run(canonicalFailure: "action 1: boom", passed: true);
        CaseRun visual = Run(canonicalFailure: null, passed: false);

        Assert.Equal(RunStatus.ExecutionFailures, CaptureRun.Status([failed, visual], Coverage(valid: true)));
        Assert.Equal(RunStatus.VisualDifferences, CaptureRun.Status([visual], Coverage(valid: true)));
        Assert.Equal(RunStatus.Passed, CaptureRun.Status([Run(canonicalFailure: null, passed: true)], Coverage(valid: true)));
        Assert.Equal(2, CaptureRun.ExitCode(RunStatus.ExecutionFailures));
        Assert.Equal(1, CaptureRun.ExitCode(RunStatus.VisualDifferences));
        Assert.Equal(0, CaptureRun.ExitCode(RunStatus.Passed));
        Assert.Equal(3, CaptureRun.ExitCode(RunStatus.SetupError));
    }

    [Fact]
    public void Invalid_coverage_is_an_execution_failure_even_when_every_row_passed()
    {
        Assert.Equal(RunStatus.ExecutionFailures, CaptureRun.Status([Run(canonicalFailure: null, passed: true)], Coverage(valid: false)));
    }

    [Fact]
    public void Unusable_runs_folder_is_a_setup_error()
    {
        string file = Path.GetTempFileName();
        try
        {
            using SampleProject project = new();
            using ServiceProvider services = Parity.Capture.Program.BuildServices();

            int exitCode = services.GetRequiredService<CaptureRun>().Execute([.. project.Options, "--runs-dir", file]);

            Assert.Equal(3, exitCode);
        }
        finally
        {
            File.Delete(file);
        }
    }

    [Fact]
    public void Summary_counts_outcomes_and_reads_back_strictly()
    {
        RunLayout layout = RunLayout.Create("runs", DateTimeOffset.UnixEpoch);
        RunReport report = new()
        {
            Layout = layout,
            Started = DateTimeOffset.UnixEpoch,
            Finished = DateTimeOffset.UnixEpoch.AddMinutes(1),
            Status = RunStatus.ExecutionFailures,
            CaseFile = "parity/cases/characters.json",
            Threshold = 0.00004,
            CanonicalSource = "bin/App.exe",
            PinnedSha256 = AppUnderTest.Original.Sha256,
            CanonicalSourceSha256Before = AppUnderTest.Original.Sha256,
            CanonicalSourceSha256After = AppUnderTest.Original.Sha256,
            CanonicalStagedSha256After = AppUnderTest.Original.Sha256,
            CandidateSource = "out/candidate/bin/App.exe",
            UiTrees = true,
            Screens = [],
            Cases = [Run(canonicalFailure: "action 1: boom", passed: true)],
        };
        ReportWriter writer = new();

        CaptureSummary summary = writer.BuildSummary(report, path => path);
        CaptureSummary readBack = ContractJson.ReadSummary(ContractJson.Write(summary));

        Assert.Equal(1, readBack.Totals.FailedSides);
        Assert.Equal(1, readBack.Totals.FailedActions);
        Assert.Equal(1, readBack.Totals.VisualPassed);
        SideExecution canonical = readBack.Cases[0].Sides[0];
        Assert.Equal(Status.Failed, canonical.Status);
        Assert.Equal("action 1: boom", canonical.Failure);
        Assert.Equal(["action 0: pointer: moved"], canonical.Interruptions);
        Assert.Null(readBack.Cases[0].Sides[1].Interruptions);
        Assert.Equal(1, canonical.Counts.Performed);
        Assert.Equal(1, canonical.Counts.Failed);
        Assert.Equal(ActionOutcome.Failed, canonical.Actions[1].Outcome);
        Assert.True(canonical.Actions[1].Optional);
        Assert.Equal("results.json", readBack.Results);
        Assert.Equal("ui-trees", readBack.UiTrees);
        Assert.Null(ContractJson.ReadSummary(ContractJson.Write(writer.BuildSummary(report with { UiTrees = false }, path => path))).UiTrees);
        Assert.Null(ContractJson.ReadSummary(ContractJson.Write(writer.BuildSummary(report with { Finished = null }, path => path))).UiTrees);
        Assert.Equal("1970-01-01T00:01:00.000Z", readBack.FinishedUtc);
    }

    private static ExecutionCoverage Coverage(bool valid) => new()
    {
        RunId = "test-run",
        Valid = valid,
        InvalidReasons = valid ? [] : ["action-gap:build-test/candidate"],
        Cases = [],
        Totals = new CoverageTotals(),
    };

    private static CaseRun Run(string? canonicalFailure, bool passed)
    {
        ParityCase parityCase = new(
            "build-test",
            "test.chum",
            "test.chum",
            CharacterMode.Build,
            [new CaptureAction("common"), new SelectTabAction("Magic", Optional: true)]);
        SideRun canonical = new(
            RunLayout.CanonicalSide,
            [
                new ActionRecord(0, "capture:common", true, OutcomeKind.Performed, null),
                new ActionRecord(1, "selectTab:Magic", false, canonicalFailure is null ? OutcomeKind.OptionalAbsent : OutcomeKind.Failed, canonicalFailure, canonicalFailure is null ? null : ActionFailureKind.NotFound),
            ],
            new Dictionary<string, string>(),
            canonicalFailure,
            TimeSpan.FromSeconds(1))
        {
            Interruptions = canonicalFailure is null ? [] : ["action 0: pointer: moved"],
        };
        SideRun candidate = canonical with
        {
            Side = RunLayout.CandidateSide,
            Actions =
            [
                new ActionRecord(0, "capture:common", true, OutcomeKind.Performed, null),
                new ActionRecord(1, "selectTab:Magic", false, OutcomeKind.OptionalAbsent, "No tab named 'Magic'."),
            ],
            Failure = null,
            Interruptions = [],
        };
        CaptureResult row = new()
        {
            Case = parityCase.Name,
            CharacterFile = parityCase.CharacterFile,
            Mode = Parity.Contracts.CaptureResults.Mode.Build,
            Capture = "common",
            Passed = passed,
            Reason = passed ? ResultReason.WithinThreshold : ResultReason.VisualDifference,
            Difference = passed ? 0 : 0.5,
        };
        return new CaseRun(parityCase, canonical, candidate, [row]);
    }
}
