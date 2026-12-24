namespace Parity.KnownDifferencesApp;

/// <summary>
/// A stand-in for the app with a window like a character form. The file it opens names the one thing in which it differs from
/// the usual window: <c>none</c>, or a known difference that a check must report.
/// </summary>
internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new CharacterForm(File.ReadAllText(args[0]).Trim()));
    }
}
