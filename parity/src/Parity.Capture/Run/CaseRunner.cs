using Parity.Capture.Cache;
using Parity.Capture.Execution;
using Parity.Capture.Staging;
using Parity.Capture.Timing;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Contracts.CaptureResults;

namespace Parity.Capture.Run;

/// <summary>
/// Runs a case on the canonical side, then the candidate side, then compares their captures; with UI trees, the
/// candidate side records one after each capture. With a
/// cache, the canonical side is restored when its key is stored; one that completed live is queued for
/// the run to store once the canonical executable is verified again. A side stopped from outside the app (see <see cref="SideRun.Interrupted"/>) runs again,
/// up to <see cref="MaximumRepeats"/> times, and its record keeps why; every other failure stands.
/// </summary>
internal sealed class CaseRunner(
    SideExecutor executor,
    IPointerRest pointerRest,
    VisualResultBuilder results,
    TimingRecorder timingRecorder,
    CacheKeyBuilder keyBuilder,
    CanonicalCaptureCache cache)
{
    public const int MaximumRepeats = 3;

    public CaseRun Run(
        ParityCase parityCase,
        RunLayout layout,
        StagedRun staged,
        UiTiming timing,
        IReadOnlySet<string>? captureFilter,
        double threshold,
        CacheSession? cacheSession,
        bool uiTrees)
    {
        CharacterCopy character = staged.CharacterCopies[parityCase.Name];
        SideRun canonical = cacheSession is null
            ? RunSide(RunLayout.CanonicalSide, staged.CanonicalExecutable, parityCase, character.Canonical, layout, timing, captureFilter)
            : RunCanonicalWithCache(cacheSession, parityCase, character.Canonical, layout, staged, timing, captureFilter);
        SideRun candidate = RunSide(RunLayout.CandidateSide, staged.CandidateExecutable, parityCase, character.Candidate, layout, timing, captureFilter,
            uiTrees ? new UiTreeRecorder(layout, parityCase.Name) : null);
        IReadOnlyList<CaptureResult> rows = results.Build(parityCase, canonical, candidate, threshold, layout.Relative);
        return new CaseRun(parityCase, canonical, candidate, rows);
    }

    private SideRun RunCanonicalWithCache(
        CacheSession session,
        ParityCase parityCase,
        string character,
        RunLayout layout,
        StagedRun staged,
        UiTiming timing,
        IReadOnlySet<string>? captureFilter)
    {
        CacheKey key = keyBuilder.Build(session, staged.CanonicalSha256, parityCase, captureFilter, timing);
        SideRun? cached = cache.TryRestore(session, key, captureName => layout.CapturePath(parityCase.Name, RunLayout.CanonicalSide, captureName));
        if (cached is not null)
        {
            session.Hits++;
            Console.WriteLine($"  {RunLayout.CanonicalSide}: from the cache, entry {key.Value} stored by run {cached.Origin.CachedFromRun}");
            return cached;
        }

        session.Misses++;
        SideRun live = RunSide(RunLayout.CanonicalSide, staged.CanonicalExecutable, parityCase, character, layout, timing, captureFilter)
            with { Origin = SideOrigin.LiveWithKey(key.Value) };
        if (live.Failed)
        {
            Console.WriteLine($"  {RunLayout.CanonicalSide}: failed, so it is not stored in the cache");
        }
        else
        {
            session.Pending.Add(new PendingStore(key, layout.RunId, live));
        }

        return live;
    }

    private SideRun RunSide(
        string side,
        string executable,
        ParityCase parityCase,
        string character,
        RunLayout layout,
        UiTiming timing,
        IReadOnlySet<string>? captureFilter,
        UiTreeRecorder? trees = null)
    {
        Console.WriteLine($"  {side}: {executable}");
        SideRun run;
        List<string> interruptions = [];
        using (timingRecorder.BeginSide(parityCase.Name, side))
        {
            while (true)
            {
                run = executor.Run(
                    side,
                    executable,
                    parityCase,
                    character,
                    timing,
                    captureFilter,
                    captureName => layout.CapturePath(parityCase.Name, side, captureName),
                    trees);
                if (!run.Interrupted || interruptions.Count == MaximumRepeats)
                {
                    break;
                }

                interruptions.Add(run.Failure!);
                Console.WriteLine($"  {side}: interrupted after {run.Duration.TotalSeconds:0.0} s, repeat {interruptions.Count} of {MaximumRepeats}: {run.Failure}");
                StartOver(run, parityCase, character, side, layout);
                pointerRest.Wait();
            }
        }

        run = run with { Interruptions = interruptions };

        Console.WriteLine(run.Failed
            ? $"  {side}: FAILED after {run.Duration.TotalSeconds:0.0} s: {run.Failure}"
            : $"  {side}: completed in {run.Duration.TotalSeconds:0.0} s, {run.Captures.Count} captures");
        return run;
    }

    /// <summary>Removes what the interrupted run captured and restores the character it may have saved.</summary>
    private static void StartOver(SideRun run, ParityCase parityCase, string character, string side, RunLayout layout)
    {
        foreach ((string captureName, string path) in run.Captures)
        {
            File.Delete(path);
            if (side == RunLayout.CandidateSide && Directory.Exists(layout.UiTrees))
            {
                File.Delete(layout.UiTreePath(parityCase.Name, captureName));
            }
        }

        File.Copy(parityCase.CharacterPath, character, overwrite: true);
    }
}
