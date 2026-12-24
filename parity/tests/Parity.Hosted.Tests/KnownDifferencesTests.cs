using System.Drawing;
using System.Drawing.Imaging;
using Microsoft.Extensions.DependencyInjection;
using Parity.Capture.Execution;
using Parity.Capture.Run;
using Parity.Capture.Ui;
using Parity.Cases;
using Parity.Compare.Ocr;
using Parity.Compare.Run;
using Parity.Contracts.CaptureResults;
using Parity.Contracts.CompareReport;
using Parity.Tests.Fakes;
using CharacterMode = Parity.Cases.CharacterMode;

namespace Parity.Hosted.Tests;

/// <summary>
/// The known differences: the capture runner's session, normalisations, comparison and threshold and the comparer together
/// report each of these between two windows, and none between two starts of the same window. The runner's cache, repeats and
/// report file are not part of it; their own tests are. The parity loop may propose changes to
/// those tools but not to this file or the stand-in app, so a proposal that hides a real difference fails here. Only a person
/// takes a difference out.
/// </summary>
public sealed class KnownDifferencesTests : IDisposable
{
    private const string Window = "window";
    private const string Dialog = "dialog";

    private static readonly UiTiming Timing = new(TimeSpan.Zero, TimeSpan.FromMilliseconds(200));

    private readonly CaptureRunFolder _run = new();
    private readonly ServiceProvider _services = Parity.Capture.Program.BuildServices();

    public void Dispose()
    {
        _services.Dispose();
        _run.Dispose();
    }

    [Theory]
    [InlineData("value", Window)]
    [InlineData("colour", Window)]
    [InlineData("moved", Window)]
    [InlineData("taller", Window)]
    [InlineData("checked", Window)]
    [InlineData("disabled", Window)]
    [InlineData("missing-control", Window)]
    [InlineData("missing-row", Window)]
    [InlineData("order", Window)]
    [InlineData("own-time", Window)]
    [InlineData("own-time-in-list", Window)]
    [InlineData("node-text", Window)]
    [InlineData("collapsed", Window)]
    [InlineData("status", Window)]
    [InlineData("title", Window)]
    [InlineData("menu", Window)]
    [InlineData("choice", Window)]
    [InlineData("tab", Window)]
    [InlineData("dialog-text", Dialog)]
    [InlineData("taller-dialog", Dialog)]
    public void A_known_difference_is_reported(string difference, string capture)
    {
        CompareReport report = Compare("none", difference, capture, out CaptureResult row);

        Assert.Equal((false, ResultReason.VisualDifference), (row.Passed, row.Reason));
        Assert.Equal(ReportStatus.Differences, report.Status);
        ReportRow reported = Assert.Single(report.Rows);
        Assert.Equal(difference == "taller-dialog" ? RowStatus.SizeMismatch : RowStatus.Analyzed, reported.Status);
        Assert.Equal(difference != "taller-dialog", report.Discrepancies.Count > 0);
    }

    [Theory]
    [InlineData(Window)]
    [InlineData(Dialog)]
    public void Two_starts_of_the_same_window_show_no_difference(string capture)
    {
        CompareReport report = Compare("none", "none", capture, out CaptureResult row);

        Assert.Equal((true, 0.0), (row.Passed, row.Difference));
        Assert.Equal(ReportStatus.Clear, report.Status);
    }

    /// <summary>Captures both windows as a run captures the app, at the runner's own threshold, and compares the captures as the comparer does.</summary>
    private CompareReport Compare(string canonical, string candidate, string capture, out CaptureResult row)
    {
        ParityAction[] opening = capture == Dialog ? [new ClickAction("cmdOpen")] : [];
        ParityCase parityCase = new("build-known", "known.chum", "known.chum", CharacterMode.Build, [.. opening, new CaptureAction(capture)]);
        SideRun left = Side(parityCase, "canonical", canonical);
        SideRun right = Side(parityCase, "candidate", candidate);
        row = Assert.Single(_services.GetRequiredService<VisualResultBuilder>().Build(parityCase, left, right, CaptureOptions.DefaultThreshold, Path.GetFileName));
        using (Bitmap first = new(left.Captures[capture]))
        using (Bitmap second = new(right.Captures[capture]))
        {
            _run.Add(capture, first, second, CaptureOptions.DefaultThreshold);
        }

        _run.WriteResults();
        using ServiceProvider comparer = Parity.Compare.Program.BuildServices();
        comparer.GetRequiredService<CompareRun>().Execute(["--run", _run.Root, "--no-ocr"]);
        return ContractJson.ReadReport(File.ReadAllText(Path.Combine(_run.Root, "compare", "report.json")));
    }

    private SideRun Side(ParityCase parityCase, string side, string difference)
    {
        string character = Path.Combine(_run.Root, $"{side}.chum");
        File.WriteAllText(character, difference);
        string app = Path.Combine(AppContext.BaseDirectory, "Parity.KnownDifferencesApp.exe");
        SideRun run = new SideExecutor(_services.GetRequiredService<ChummerUiDriver>()).Run(
            side, app, parityCase, character, Timing, null, name => Path.Combine(_run.Root, $"{side}-{name}.png"));
        Assert.Null(run.Failure);
        return run;
    }
}
