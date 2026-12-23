using Parity.Capture.Ui;

namespace Parity.Capture.Execution;

/// <summary>
/// Ends the app when an action on it takes too long. A window message sent to the app returns only once the app has
/// handled it, which it never does while a dialog it opened waits for an answer; with the app the call ends too.
/// </summary>
internal sealed class ActionLimit(TimeSpan limit)
{
    /// <summary>More than the timeouts of any one action together.</summary>
    public static readonly TimeSpan Default = TimeSpan.FromMinutes(5);

    /// <summary>
    /// Runs <paramref name="action"/>; one that does not end within the limit and <paramref name="extra"/> has the app of
    /// <paramref name="session"/> ended, and fails as a timeout however it ends then.
    /// </summary>
    public void Run(IAppSession session, TimeSpan extra, Action action)
    {
        TimeSpan allowed = limit + extra;
        int state = Running;
        void End()
        {
            if (Interlocked.CompareExchange(ref state, Aborted, Running) == Running)
            {
                session.Abort();
            }
        }

        Exception? failure = null;
        using (System.Threading.Timer timer = new(_ => End(), null, allowed, Timeout.InfiniteTimeSpan))
        {
            try
            {
                action();
            }
            catch (Exception error) when (Volatile.Read(ref state) == Aborted)
            {
                failure = error;
            }
        }

        if (Interlocked.CompareExchange(ref state, Ended, Running) == Aborted)
        {
            throw new ActionFailedException(
                ActionFailureKind.Timeout, $"The action did not end within {allowed.TotalSeconds:0} s, so the app was ended.", failure);
        }
    }

    private const int Running = 0;
    private const int Ended = 1;
    private const int Aborted = 2;
}
