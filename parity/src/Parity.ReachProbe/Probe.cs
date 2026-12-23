using System.Diagnostics;
using System.Globalization;
using System.Text;

namespace Parity.ReachProbe;

/// <summary>
/// Notes which methods of an instrumented library a process ran, each once, in
/// <c>reach/&lt;process&gt;-&lt;time&gt;.txt</c> beside the app: first the command line, then one
/// method number per line, written at once so that a killed app loses none.
/// </summary>
public static class Probe
{
    /// <summary>The folder beside the app that holds the notes.</summary>
    public const string Folder = "reach";

    private static readonly object Gate = new();
    private static readonly StreamWriter? Notes = Open();

    // Read without the lock: a method that two threads run first at once is noted by one of them.
    private static volatile bool[] seen = new bool[4096];

    /// <summary>Called first by every instrumented method, with its number.</summary>
    public static void Hit(int method)
    {
        bool[] known = seen;
        if (method < known.Length && known[method])
        {
            return;
        }

        Note(method);
    }

    private static void Note(int method)
    {
        lock (Gate)
        {
            if (method >= seen.Length)
            {
                bool[] larger = new bool[Math.Max(method + 1, seen.Length * 2)];
                Array.Copy(seen, larger, seen.Length);
                seen = larger;
            }

            if (seen[method])
            {
                return;
            }

            seen[method] = true;
            try
            {
                Notes?.WriteLine(method.ToString(CultureInfo.InvariantCulture));
            }
            catch (IOException)
            {
                // A note that cannot be written must not change what the app does.
            }
        }
    }

    private static StreamWriter? Open()
    {
        try
        {
            string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Folder);
            Directory.CreateDirectory(folder);
            int process = Process.GetCurrentProcess().Id;
            string path = Path.Combine(folder, $"{process}-{DateTime.UtcNow.Ticks}.txt");
            StreamWriter notes = new(path, append: false, new UTF8Encoding(false));
            notes.AutoFlush = true;
            notes.WriteLine(Environment.CommandLine.Replace('\r', ' ').Replace('\n', ' '));
            return notes;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}
