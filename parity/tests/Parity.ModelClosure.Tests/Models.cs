using System.Xml;

namespace Parity.ModelClosure.Tests.Models;

// Small models the walk is run on: each one hides its use of System.Xml in another place, or has none.

internal sealed class CleanModel
{
    public CleanPart Part { get; } = new();

    public string Describe() => "a < b and b > c";
}

internal sealed class CleanPart
{
    public List<int> Numbers { get; } = [];
}

internal sealed class DirectModel
{
    public string Name(XmlNode node) => node.Name;
}

internal sealed class BodyModel
{
    public int Count()
    {
        object document = new XmlDocument();
        return document.GetHashCode();
    }
}

internal sealed class GenericModel
{
    public Dictionary<string, List<XmlElement[]>> Elements { get; } = [];
}

internal sealed class IndirectModel
{
    public IndirectPart? Part { get; set; }
}

internal sealed class IndirectPart
{
    public Func<DirectModel>? Make { get; set; }
}

internal sealed class LambdaModel
{
    public Func<object> Make() => () => new XmlDocument();
}

internal class BaseModel
{
    protected XmlNode? Node { get; set; }
}

internal sealed class DerivedModel : BaseModel;

internal sealed class HandWrittenModel
{
    public string Save(string name) => "<character><name>" + name + "</name></character>";
}

internal sealed class ReflectionModel
{
    public Type? Find() => Type.GetType("System.Xml.XmlDocument, System.Xml");
}

[AttributeUsage(AttributeTargets.All)]
internal sealed class UsesAttribute(Type type) : Attribute
{
    public Type Type { get; } = type;
}

[Uses(typeof(XmlDocument))]
internal sealed class AttributeModel;

internal sealed class ParameterModel
{
    public string Name([Uses(typeof(XmlDocument))] string name) => name;
}

internal sealed class ReturnModel
{
    [return: Uses(typeof(XmlDocument))]
    public string Name() => "";
}

internal sealed class EventModel
{
    [Uses(typeof(XmlDocument))]
    public event EventHandler? Changed;

    public void Change() => Changed?.Invoke(this, EventArgs.Empty);
}

internal interface IStore
{
    void Save(string name);
}

internal sealed class HookModel
{
    public IStore? Store { get; set; }
}

internal sealed class XmlStore : IStore
{
    public void Save(string name) => new XmlDocument().LoadXml(name);
}

internal sealed class SwitchModel
{
    public string Name(int value) => value switch
    {
        0 => "zero", 1 => "one", 2 => "two", 3 => "three", 4 => "four", 5 => "five", 6 => "six",
        _ => new XmlDocument().Name,
    };
}

internal interface IHelpedStore
{
    void Save(string name);
}

internal sealed class HelpedHookModel
{
    public IHelpedStore? Store { get; set; }
}

internal sealed class HelpedStore : IHelpedStore
{
    public void Save(string name) => StoreHelper.Write(name);
}

internal static class StoreHelper
{
    public static void Write(string name) => new XmlDocument().LoadXml(name);
}

internal interface IInheritedStore
{
    void Save(string name);
}

internal sealed class InheritedHookModel
{
    public IInheritedStore? Store { get; set; }
}

internal abstract class PlainStore : IInheritedStore
{
    public abstract void Save(string name);
}

internal sealed class InheritedStore : PlainStore
{
    public override void Save(string name) => new XmlDocument().LoadXml(name);
}

internal sealed class ObjectFieldModel
{
    public object? Held = null;
}

internal sealed class ObjectListModel
{
    public List<object[]> Held = [];
}

internal sealed class OldListModel
{
    public System.Collections.ArrayList Held = [];
}

internal sealed class WideFieldModel
{
    public IDisposable? Held = null;
}

internal sealed class ObjectParameterModel
{
    public bool Hold(object value) => value is null;

    public bool HoldAny<T>(T value) => value is null;
}

internal delegate object GiveObject();

internal sealed class AskingModel
{
    public GiveObject? Ask = null;
}

internal interface IGiver
{
    object Give();
}

internal sealed class AskingInterfaceModel
{
    public IGiver? Giver = null;
}

internal sealed class DynamicModel
{
    public string Name(List<int> value)
    {
        dynamic any = value;
        return any.Name;
    }
}

internal sealed class MemberByNameModel
{
    public string? Name(string value) => value.GetType().GetProperty("Name")?.GetValue(value)?.ToString();
}

internal sealed class MadeByTypeModel
{
    public string? Make(Type type) => Activator.CreateInstance(type)?.ToString();
}

internal sealed class InvokedModel
{
    public string? Run(Action action) => action.DynamicInvoke()?.ToString();
}

internal interface INotified
{
    void Changed(object sender);
}

internal class CleanBase;

internal sealed class PrescribedModel : IComparer<string>, System.Collections.IComparer
{
    public INotified? Listener { get; set; }

    public event EventHandler? Changed;

    public override bool Equals(object? obj) => ReferenceEquals(this, obj);

    public override int GetHashCode() => 1;

    public int Compare(string? x, string? y) => 0;

    public int Compare(object? x, object? y) => 0;

    public T Make<T>()
        where T : CleanBase, new() => new();

    public void Change()
    {
        Listener?.Changed(this);
        Changed?.Invoke(this, EventArgs.Empty);
    }
}
