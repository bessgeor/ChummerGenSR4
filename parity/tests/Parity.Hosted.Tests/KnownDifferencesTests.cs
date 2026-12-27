using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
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
    [InlineData("comma", Window)]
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

    /// <summary>One character in an image as large as a window of a large screen, drawn as the app draws a label: the size of the window hides nothing.</summary>
    [Theory]
    [InlineData("25", "26")]
    [InlineData("1.5", "1,5")]
    [InlineData("Skills", "Skill")]
    [InlineData("Bill", "Bi1l")]
    [InlineData("a", "a.")]
    public void One_changed_character_in_a_large_window_is_reported(string canonical, string candidate)
    {
        ParityCase parityCase = new("build-known", "known.chum", "known.chum", CharacterMode.Build, [new CaptureAction(Window)]);

        CompareReport report = Compare(parityCase, Window, Drawn("canonical", canonical), Drawn("candidate", candidate), out CaptureResult row);

        Assert.Equal((false, ResultReason.VisualDifference), (row.Passed, row.Reason));
        Assert.True(row.Difference > 0);
        Assert.Equal((ReportStatus.Differences, 1), (report.Status, report.Discrepancies.Count));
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
        return Compare(parityCase, capture, Side(parityCase, "canonical", canonical), Side(parityCase, "candidate", candidate), out row);
    }

    private CompareReport Compare(ParityCase parityCase, string capture, SideRun left, SideRun right, out CaptureResult row)
    {
        row = Assert.Single(_services.GetRequiredService<VisualResultBuilder>().Build(parityCase, left, right, CaptureOptions.DefaultThreshold, Path.GetFileName));
        using (Bitmap first = new(left.Captures[capture]))
        using (Bitmap second = new(right.Captures[capture]))
        {
            _run.Add(capture, first, second, CaptureOptions.DefaultThreshold);
        }

        _run.WriteResults();
        using ServiceProvider comparer = Parity.Compare.Program.BuildServices();
        comparer.GetRequiredService<CompareRun>().Execute(["--run", _run.Root, "--no-ocr"]);
        string pair = Path.Combine(
            Environment.GetEnvironmentVariable("TRIAL_PAIRS")!,
            string.Concat(TestContext.Current.Test!.TestDisplayName.Split('.')[^1].Select(c => char.IsAsciiLetterOrDigit(c) || c is '-' or ',' ? c : '_')) + "-" + Guid.NewGuid().ToString("N")[..4]);
        Directory.CreateDirectory(pair);
        File.WriteAllText(Path.Combine(pair, "name.txt"), TestContext.Current.Test!.TestDisplayName);
        File.Copy(left.Captures[capture], Path.Combine(pair, "canonical.png"));
        File.Copy(right.Captures[capture], Path.Combine(pair, "candidate.png"));
        File.Copy(Path.Combine(_run.Root, "compare", "report.json"), Path.Combine(pair, "report.json"));
        return ContractJson.ReadReport(File.ReadAllText(Path.Combine(_run.Root, "compare", "report.json")));
    }

    /// <summary>A side whose capture is a window of 3840 x 2160 pixels with a text in it.</summary>
    private SideRun Drawn(string side, string text)
    {
        string path = Path.Combine(_run.Root, $"{side}-{Window}.png");
        using Bitmap bitmap = new(3840, 2160, PixelFormat.Format32bppArgb);
        using (Graphics graphics = Graphics.FromImage(bitmap))
        {
            graphics.Clear(SystemColors.Control);
            TextRenderer.DrawText(graphics, text, SystemFonts.DefaultFont, new Point(1900, 1000), Color.Black, SystemColors.Control);
        }

        bitmap.Save(path, ImageFormat.Png);
        return new SideRun(side, [new ActionRecord(0, $"capture:{Window}", true, OutcomeKind.Performed, null)], new Dictionary<string, string> { [Window] = path }, null, TimeSpan.Zero);
    }

    private SideRun Side(ParityCase parityCase, string side, string difference)
    {
        string character = Path.Combine(_run.Root, $"{side}.chum");
        File.WriteAllText(character, difference);
        string app = Path.Combine(AppContext.BaseDirectory, "Parity.KnownDifferencesApp.exe");
        SideRun run = new SideExecutor(_services.GetRequiredService<AppUiDriver>()).Run(
            side, app, parityCase, character, Timing, null, name => Path.Combine(_run.Root, $"{side}-{name}.png"));
        Assert.Null(run.Failure);
        return run;
    }
}
