using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.CompilerServices;

namespace Parity.Tests;

/// <summary>
/// .NET lists the image encoders on the first save and shares the list before it has filled it, so of two tests that save
/// their first picture at the same time one can fail with no encoder. One save before any test starts fills the list.
/// </summary>
internal static class ImageEncoders
{
    [ModuleInitializer]
    internal static void List()
    {
        using Bitmap picture = new(1, 1);
        using MemoryStream png = new();
        picture.Save(png, ImageFormat.Png);
    }
}
