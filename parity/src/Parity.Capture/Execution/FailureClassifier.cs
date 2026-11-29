using System.Windows.Automation;
using Parity.Capture.Ui;

namespace Parity.Capture.Execution;

/// <summary>The kind of an action's failure, from the exception that ended it; a call kept while its dialog was open fails for the kind of its own failure.</summary>
internal static class FailureClassifier
{
    public static ActionFailureKind Classify(Exception error) => error switch
    {
        ActionFailedException failed => failed.Kind,
        DialogSafeCaller.KeptCallFailedException kept => Classify(kept.InnerException!),
        TabNotFoundException => ActionFailureKind.NotFound,
        TimeoutException => ActionFailureKind.Timeout,
        ElementNotAvailableException => ActionFailureKind.WindowGone,
        _ => ActionFailureKind.Other,
    };
}
