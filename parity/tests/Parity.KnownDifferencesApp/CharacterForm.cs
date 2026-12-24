using System.Globalization;

namespace Parity.KnownDifferencesApp;

/// <summary>
/// The window, with the kinds of controls the app uses and a time that is new at each start. Each difference is clearly more
/// than the runner's threshold lets pass, which is about 30 pixels on a screen of 1024 x 768: one letter can be less.
/// </summary>
internal sealed class CharacterForm : Form
{
    private const string ShownTime = "dddd, MMMM d, yyyy h:mm tt";

    private readonly string _difference;

    public CharacterForm(string difference)
    {
        _difference = difference;
        Name = "frmCareer";
        Text = Is("title") ? "Another character" : "Known differences";
        ClientSize = new Size(700, 520);

        Label karma = new() { Name = "lblKarma", Text = Is("value") ? "Karma: 140" : "Karma: 25", Location = new Point(20, 20), AutoSize = true };
        karma.ForeColor = Is("colour") ? Color.DarkRed : Color.Black;
        TextBox alias = new() { Name = "txtAlias", Text = "Ghost", Location = new Point(Is("moved") ? 121 : 120, 50), Width = 160 };
        CheckBox option = new() { Name = "chkOption", Text = "Bonded", Checked = Is("checked"), Location = new Point(20, 80), AutoSize = true };
        Button add = new() { Name = "cmdAdd", Text = "Add", Enabled = !Is("disabled"), Location = new Point(120, 80), Size = new Size(90, Is("taller") ? 24 : 23) };
        Button remove = new() { Name = "cmdRemove", Text = "Remove", Visible = !Is("missing-control"), Location = new Point(220, 80), Size = new Size(90, 23) };
        Button open = new() { Name = "cmdOpen", Text = "Open", Location = new Point(320, 80), Size = new Size(90, 23) };
        open.Click += (_, _) => ShowDialogWindow();
        DateTimePicker now = Picker("datNow", DateTime.Now, 120);
        DateTimePicker own = Picker("datOwn", new DateTime(2005, 6, 7, 8, Is("own-time") ? 10 : 9, 0), 150);
        ComboBox type = new() { Name = "cboType", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Human", "Elf" }, SelectedIndex = Is("choice") ? 1 : 0, Location = new Point(300, 50), Width = 110 };
        TabControl tabs = new() { Name = "tabInfo", Location = new Point(20, 380), Size = new Size(400, 60), TabPages = { "Common", Is("tab") ? "Magician" : "Skills" } };
        MenuStrip menu = new() { Name = "mnuMain", Dock = DockStyle.Bottom, Items = { "File", Is("menu") ? "Special" : "Tools" } };
        Controls.AddRange([type, tabs, menu, karma, alias, option, add, remove, open, now, own, Expenses(), Gear(), new StatusStrip { Name = "stsStatus", Items = { Is("status") ? "Karma 140" : "Karma 25" } }]);
    }

    private bool Is(string difference) => _difference == difference;

    private static DateTimePicker Picker(string name, DateTime value, int top) =>
        new() { Name = name, Format = DateTimePickerFormat.Custom, CustomFormat = ShownTime, Value = value, Location = new Point(20, top), Width = 320 };

    private ListView Expenses()
    {
        ListView list = new() { Name = "lstKarma", View = View.Details, Location = new Point(20, 190), Size = new Size(400, 180) };
        list.Columns.Add("Date", 150);
        list.Columns.Add("Amount", 60);
        list.Columns.Add("Reason", 150);
        List<ListViewItem> rows =
        [
            new([DateTime.Now.ToString("g", CultureInfo.CurrentCulture), "5", "Run"]),
            new([new DateTime(2010, 9, 19, 17, Is("own-time-in-list") ? 51 : 50, 0).ToString("g", CultureInfo.CurrentCulture), "12", "Starting"]),
            new([new DateTime(2010, 9, 20, 17, 50, 0).ToString("g", CultureInfo.CurrentCulture), "-3", "Skill"]),
        ];
        if (Is("missing-row"))
        {
            rows.RemoveAt(2);
        }

        if (Is("order"))
        {
            rows.Reverse(1, 2);
        }

        list.Items.AddRange([.. rows]);
        return list;
    }

    private TreeView Gear()
    {
        TreeView tree = new() { Name = "treGear", Location = new Point(440, 20), Size = new Size(230, 350) };
        TreeNode weapon = tree.Nodes.Add(Is("node-text") ? "Ares Predator" : "Ares Predator IV");
        weapon.Nodes.Add("Smartgun System");
        if (!Is("collapsed"))
        {
            weapon.Expand();
        }

        return tree;
    }

    /// <summary>A dialog, five pixels taller as fifty of the app's were without its marking for the version of Windows.</summary>
    private void ShowDialogWindow()
    {
        using Form dialog = new()
        {
            Name = "frmDialog", Text = "Select", FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterParent,
            MinimizeBox = false, MaximizeBox = false, ClientSize = new Size(300, Is("taller-dialog") ? 205 : 200),
        };
        dialog.Controls.Add(new Label { Name = "lblQuestion", Text = Is("dialog-text") ? "Select a skill:" : "Select a Skill:", Location = new Point(20, 20), AutoSize = true });
        dialog.ShowDialog(this);
    }
}
