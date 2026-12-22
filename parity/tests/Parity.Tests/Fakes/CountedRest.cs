using Parity.Capture.Ui;

namespace Parity.Tests.Fakes;

/// <summary>A pointer that rests at once; counts how often that was waited for.</summary>
internal sealed class CountedRest : IPointerRest
{
    public int Waits { get; private set; }

    public void Wait() => Waits++;
}
