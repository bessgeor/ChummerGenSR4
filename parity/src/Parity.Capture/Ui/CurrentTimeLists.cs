using System.Globalization;
using System.Text;
using Parity.Capture.Interop;

namespace Parity.Capture.Ui;

/// <summary>
/// Shows one fixed time in the list rows that hold the current time, for as long as a capture takes. An app can
/// write the time into a list, such as a log of what was spent, whenever an action changes something, and the two sides run at
/// different times. Only what is drawn changes; the app is told nothing and each row gets its text back.
/// </summary>
internal sealed class CurrentTimeLists(TimeProvider time)
{
    private const string ListClass = "SysListView32";
    private const int TextLength = 260;

    /// <summary>The size of an <c>LVITEM</c> of a 64-bit process, the larger one.</summary>
    private const int ItemSize = 88;
    private static readonly TimeSpan Rounding = TimeSpan.FromMinutes(1);

    /// <summary>
    /// Runs <paramref name="capture"/> while every text in the rows in view of the lists in <paramref name="window"/> that is
    /// a date and time between <paramref name="appStart"/> (local time) and now shows <see cref="CurrentTimePickers.Shown"/>.
    /// Any other text stays.
    /// </summary>
    public T Fix<T>(IntPtr window, DateTime appStart, Func<T> capture)
    {
        List<IntPtr> lists = ChildWindows.VisibleOf(window, ListClass);
        if (lists.Count == 0)
        {
            return capture();
        }

        using AppMemory memory = new(window, ItemSize + (TextLength * sizeof(char)));
        List<(IntPtr List, int Row, int Column, string Text)> changed = [];
        string shown = CurrentTimePickers.Shown.ToString("g", CultureInfo.CurrentCulture);
        try
        {
            foreach (IntPtr list in lists)
            {
                foreach ((int row, int column) in CellsInView(list))
                {
                    string text = Read(memory, list, row, column);
                    if (IsCurrent(text, appStart) && TryWrite(memory, list, row, column, shown))
                    {
                        changed.Add((list, row, column, text));
                    }
                }
            }

            Redraw(changed.Select(cell => cell.List));
            return capture();
        }
        finally
        {
            // As for the pickers: a list that is gone needs nothing back, and the app holds the texts itself.
            foreach ((IntPtr list, int row, int column, string text) in changed)
            {
                TryWrite(memory, list, row, column, text);
            }

            Redraw(changed.Select(cell => cell.List));
        }
    }

    private static IEnumerable<(int Row, int Column)> CellsInView(IntPtr list)
    {
        int top = Ask(list, NativeMethods.LvmGetTopIndex);
        // One more than fit, for a row only partly in view.
        int end = Math.Min(Ask(list, NativeMethods.LvmGetItemCount), top + Ask(list, NativeMethods.LvmGetCountPerPage) + 1);
        IntPtr header = NativeMethods.SendMessage(list, NativeMethods.LvmGetHeader, IntPtr.Zero, IntPtr.Zero);
        int columns = header == IntPtr.Zero ? 1 : Math.Max(1, Ask(header, NativeMethods.HdmGetItemCount));
        return from row in Enumerable.Range(top, Math.Max(0, end - top))
               from column in Enumerable.Range(0, columns)
               select (row, column);
    }

    /// <summary>Whether a text is a date and time in the range; a number, a name or a time alone is none.</summary>
    private bool IsCurrent(string text, DateTime appStart) =>
        text.Contains(CultureInfo.CurrentCulture.DateTimeFormat.TimeSeparator, StringComparison.Ordinal)
        && DateTime.TryParse(text, CultureInfo.CurrentCulture, DateTimeStyles.NoCurrentDateDefault, out DateTime value)
        && value >= appStart - Rounding
        && value <= time.GetLocalNow().DateTime + Rounding;

    private static string Read(AppMemory memory, IntPtr list, int row, int column)
    {
        if (!memory.TryWrite(0, Item(memory, column)))
        {
            return string.Empty;
        }

        int length = (int)NativeMethods.SendMessage(list, NativeMethods.LvmGetItemText, new IntPtr(row), memory.Address);
        return length <= 0 ? string.Empty : Encoding.Unicode.GetString(memory.Read(ItemSize, Math.Min(length, TextLength - 1) * sizeof(char)));
    }

    private static bool TryWrite(AppMemory memory, IntPtr list, int row, int column, string text) =>
        memory.TryWrite(0, Item(memory, column))
        && memory.TryWrite(ItemSize, Encoding.Unicode.GetBytes(text + '\0'))
        && NativeMethods.SendMessage(list, NativeMethods.LvmSetItemText, new IntPtr(row), memory.Address) != IntPtr.Zero;

    /// <summary>An <c>LVITEM</c> that names a column and the text after it in the app's memory, laid out as the app's process has it.</summary>
    private static byte[] Item(AppMemory memory, int column)
    {
        byte[] item = new byte[ItemSize];
        BitConverter.TryWriteBytes(item.AsSpan(8), column);
        long text = memory.Address.ToInt64() + ItemSize;
        if (memory.Is32Bit)
        {
            BitConverter.TryWriteBytes(item.AsSpan(20), (int)text);
            BitConverter.TryWriteBytes(item.AsSpan(24), TextLength);
        }
        else
        {
            BitConverter.TryWriteBytes(item.AsSpan(24), text);
            BitConverter.TryWriteBytes(item.AsSpan(32), TextLength);
        }

        return item;
    }

    private static int Ask(IntPtr window, int message) => (int)NativeMethods.SendMessage(window, message, IntPtr.Zero, IntPtr.Zero);

    private static void Redraw(IEnumerable<IntPtr> lists)
    {
        foreach (IntPtr list in lists.Distinct())
        {
            NativeMethods.RedrawWindow(list, IntPtr.Zero, IntPtr.Zero, NativeMethods.RdwInvalidate | NativeMethods.RdwUpdateNow);
        }
    }
}
