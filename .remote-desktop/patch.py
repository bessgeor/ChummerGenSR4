import sys
p="parity/src/Parity.Capture/Ui/AppSession.cs"; s=open(p,encoding="utf-8-sig").read()
old="        Bitmap picture = capturer.Capture(window, bounds, cursor);\n        try\n"
nl="\r\n" if "\r\n" in s else "\n"
s=s.replace("\r\n","\n")
assert s.count(old)==1
s=s.replace(old,"        Bitmap picture = capturer.Capture(window, bounds, cursor);\n        ChartTrial.Look(window, bounds, picture, () => capturer.Capture(window, bounds, cursor));\n        try\n")
open(p,"w",encoding="utf-8").write(s)
open("parity/src/Parity.Capture/Ui/ChartTrial.cs","w").write('''
using System.Windows.Automation;
using Parity.Capture.Interop;
using Parity.Imaging;
namespace Parity.Capture.Ui;
internal static class ChartTrial
{
    private static ArgbImage? _last;
    private static bool _shown;
    public static void Look(IntPtr window, Rectangle bounds, Bitmap picture, Func<Bitmap> take)
    {
        AutomationElement? chart = AutomationElement.FromHandle(window).FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, "chtKarma"));
        if (chart is null || chart.Current.IsOffscreen) return;
        var r = chart.Current.BoundingRectangle;
        Rectangle at = new((int)r.X - bounds.X, (int)r.Y - bounds.Y, (int)r.Width, (int)r.Height);
        ArgbImage first = ArgbImage.FromBitmap(picture);
        Console.WriteLine($"TRIAL K {first[at.X + 39, at.Y + 142]:X8} {first[at.X + 37, at.Y + 143]:X8} up {Environment.TickCount64 / 1000} s");
        if (_last is not null) Print("previous launch -> this", _last, first, at);
        IntPtr handle = new(chart.Current.NativeWindowHandle);
        ArgbImage before = first;
        for (int i = 1; i <= 1; i++)
        {
            NativeMethods.RedrawWindow(handle, IntPtr.Zero, IntPtr.Zero, NativeMethods.RdwInvalidate | NativeMethods.RdwUpdateNow);
            using Bitmap again = take();
            ArgbImage next = ArgbImage.FromBitmap(again);
            Print($"redraw {i} against the one before", before, next, at);
            before = next;
        }
        if (_last is not null) Print("previous launch -> this after redraws", _last, before, at);
        _last = first;
        if (!_shown)
        {
            _shown = true;
            using Bitmap crop = first.Crop(Rectangle.Intersect(at, new Rectangle(Point.Empty, first.Size))).ToBitmap();
            using MemoryStream stream = new();
            crop.Save(stream, System.Drawing.Imaging.ImageFormat.Png);
            Console.WriteLine("TRIALPNG " + Convert.ToBase64String(stream.ToArray()));
        }
    }
    private static void Print(string what, ArgbImage a, ArgbImage b, Rectangle at)
    {
        List<string> found = [];
        if (a.Size != b.Size) found.Add("size");
        else for (int y = 0; y < a.Height; y++) for (int x = 0; x < a.Width; x++)
            if (a[x, y] != b[x, y]) found.Add($"({x - at.X},{y - at.Y}) {a[x, y]:X8}>{b[x, y]:X8}");
        Console.WriteLine($"TRIAL {what}: {found.Count} differ, chart {at}: {string.Join(" ", found.Take(12))}");
    }
}
''')
