namespace Parity.Capture.Ui;

/// <summary>The mouse pointer as a hover moves it; each call fails with a <see cref="PointerException"/>.</summary>
internal interface IHoverPointer
{
    /// <summary>Moves the pointer and fails when it is not there afterwards.</summary>
    void MoveTo(Point point);

    /// <summary>Fails when the pointer is elsewhere, which means that somebody moved it.</summary>
    void EnsureAt(Point spot);
}
