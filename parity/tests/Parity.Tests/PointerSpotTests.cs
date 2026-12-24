using Parity.Capture.Ui;

namespace Parity.Tests;

public sealed class PointerSpotTests
{
    [Fact]
    public void The_spot_lies_inside_a_window_without_a_title_bar() =>
        Assert.Equal(new Point(50, 11), PointerParker.SpotFor(new Rectangle(0, 10, 100, 100), 0));
}
