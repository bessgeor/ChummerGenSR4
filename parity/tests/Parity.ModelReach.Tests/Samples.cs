namespace Parity.ModelReach.Tests;

/// <summary>What the tests instrument: a copy of this assembly.</summary>
public sealed class Sample
{
    private int amount;

    public int Amount { get => amount; set => amount = value; }

    public int Automatic { get; set; }

    public int Doubled => amount * 2;

    public static int Caught(string text)
    {
        try
        {
            return int.Parse(text, System.Globalization.CultureInfo.InvariantCulture);
        }
        catch (FormatException)
        {
            return Fallback();
        }
    }

    public static int Fallback() => new[] { 1, 2, 3 }.Where(item => item > 1).Sum();

    public static int Unused(int left, string right) => left + right.Length;
}
