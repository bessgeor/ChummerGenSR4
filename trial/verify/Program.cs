// Compares every pair as Verify does with one of its picture comparers, and prints one JSON line per pair.
using System.Diagnostics;
using System.Text.Json;
using DiffEngine;
using ImageMagick;
using VerifyTests;

string comparer = args[0], pairs = args[1];
DiffRunner.Disabled = true;
switch (comparer)
{
    case "bytes": break;
    case "magick": VerifyImageMagick.RegisterComparers(); break;
    case "magick-strict": VerifyImageMagick.RegisterComparers(1e-9, ErrorMetric.Absolute); break;
    case "hash": VerifyImageHash.Initialize(); break;
    case "sharp": VerifyImageSharpCompare.Initialize(); break;
    case "phash": VerifyPhash.Initialize(); break;
    default: throw new ArgumentException(comparer);
}

foreach (string pair in Directory.GetDirectories(pairs).Order())
{
    string folder = Directory.CreateTempSubdirectory("verify-").FullName;
    File.Copy(Path.Combine(pair, "canonical.png"), Path.Combine(folder, "picture.verified.png"));
    Stopwatch clock = Stopwatch.StartNew();
    string outcome, message = "";
    try
    {
        using InnerVerifier verifier = new(folder, "picture");
        await verifier.VerifyFile(Path.Combine(pair, "candidate.png"));
        outcome = "same";
    }
    catch (Exception exception)
    {
        outcome = exception.GetType().Name.Contains("Verify") ? "differs" : "error";
        message = exception.Message.Replace("\r", "").Replace("\n", " | ");
    }
    Console.WriteLine(JsonSerializer.Serialize(new { tool = "verify-" + comparer, pair = Path.GetFileName(pair), outcome, ms = clock.ElapsedMilliseconds, message = message.Length > 300 ? message[..300] : message }));
}
