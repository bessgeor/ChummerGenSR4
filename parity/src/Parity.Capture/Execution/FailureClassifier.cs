using System.Windows.Automation;
using Parity.Capture.Ui;

namespace Parity.Capture.Execution;

/// <summary>The kind of an action's failure, from the exception that ended it.</summary>
internal static class FailureClassifier
{
    public static ActionFailureKind Classify(Exception error) => error switch
    {
        ActionFailedException failed => failed.Kind,
        TabNotFoundException => ActionFailureKind.NotFound,
        TimeoutException => ActionFailureKind.Timeout,
        ElementNotAvailableException => ActionFailureKind.WindowGone,
        _ => ActionFailureKind.Other,
    };
}
