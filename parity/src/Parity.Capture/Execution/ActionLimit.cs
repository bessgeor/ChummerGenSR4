using System.Runtime.ExceptionServices;
using Parity.Capture.Ui;

namespace Parity.Capture.Execution;

/// <summary>
/// Ends the app when an action on it takes too long. A window message sent to the app returns only once the app has
/// handled it, which it never does while a dialog it opened waits for an answer; with the app the call ends too.
/// </summary>
internal sealed class ActionLimit(TimeSpan limit)
{
    /// <summary>More than any action takes; only a save and reload whose every wait runs to its end comes near it.</summary>
    public static readonly TimeSpan Default = TimeSpan.FromMinutes(5);

    /// <summary>
    /// Runs <paramref name="action"/>; one that does not end within the limit and <paramref name="extra"/> has the app of
    /// <paramref name="session"/> ended, and fails as a timeout however it ends then.
    /// </summary>
    public void Run(IAppSession session, TimeSpan extra, Action action)
    {
        TimeSpan allowed = limit + extra;
        Lock gate = new();
        bool ended = false;
        bool aborted = false;
        void End()
        {
            // Held while the app is ended, so that nothing disposes of the session meanwhile.
            lock (gate)
            {
                if (!ended)
                {
                    aborted = true;
                    session.Abort();
                }
            }
        }

        Exception? failure = null;
        using (System.Threading.Timer timer = new(_ => End(), null, allowed, Timeout.InfiniteTimeSpan))
        {
            try
            {
                action();
            }
            catch (Exception error)
            {
                failure = error;
            }

            lock (gate)
            {
                ended = true;
            }
        }

        if (aborted)
        {
            throw new ActionFailedException(
                ActionFailureKind.Timeout, $"The action did not end within {allowed.TotalSeconds:0} s, so the app was ended.", failure);
        }

        if (failure is not null)
        {
            ExceptionDispatchInfo.Throw(failure);
        }
    }
}
