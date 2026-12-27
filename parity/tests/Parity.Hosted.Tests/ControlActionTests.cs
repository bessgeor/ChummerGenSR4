using System.Drawing;
using System.Windows.Forms;
using Parity.Capture.Ui;
using Parity.Cases;

namespace Parity.Hosted.Tests;

/// <summary>
/// Each acting action on each type of control it takes, and the failures the capture runner records with their kinds,
/// performed on real Windows Forms controls through the capture runner's UI Automation access. These tests show windows
/// and send keys, so they need the interactive desktop to themselves.
/// </summary>
public sealed class ControlActionTests
{
    [Theory]
    [InlineData("TextBox")]
    [InlineData("MaskedTextBox")]
    [InlineData("RichTextBox")]
    [InlineData("MultilineTextBox")]
    [InlineData("ComboBox")]
    public void SetValue_types_into_a_text_control(string type)
    {
        Control control = type switch
        {
            "TextBox" => new TextBox(),
            "MaskedTextBox" => new MaskedTextBox(),
            "RichTextBox" => new RichTextBox { Multiline = false },
            "MultilineTextBox" => new TextBox { Multiline = true, Height = 80 },
            _ => new ComboBox { DropDownStyle = ComboBoxStyle.DropDown, Items = { "Alpha", "Beta" } },
        };
        control.Name = "txtValue";
        using FormHost host = new(form => Add(form, control, new TextBox { Name = "txtNext" }));

        host.Actions.SetValue(host.Context, "txtValue", "Example Name");

        Assert.Equal("Example Name", host.Read<Control, string>("txtValue", box => box.Text));
        Assert.False(host.Read<Control, bool>("txtValue", box => box.ContainsFocus));
    }

    [Fact]
    public void SetValue_types_into_a_numeric_up_down()
    {
        using FormHost host = new(form => Add(form, new NumericUpDown { Name = "nudKarma", Maximum = 10 }, new TextBox { Name = "txtNext" }));

        host.Actions.SetValue(host.Context, "nudKarma", "5");

        Assert.Equal(5m, host.Read<NumericUpDown, decimal>("nudKarma", box => box.Value));
    }

    [Fact]
    public void Click_invokes_a_button()
    {
        int clicks = 0;
        using FormHost host = new(form => Add(form, Button("cmdAdd", () => clicks++)));

        host.Actions.Click(host.Context, "cmdAdd");

        Assert.Equal(1, host.Read(_ => clicks));
    }

    [Fact]
    public void Click_invokes_a_subclass_of_a_button()
    {
        int clicks = 0;
        using FormHost host = new(form =>
        {
            DerivedButton button = new() { Name = "cmdDerived", Text = "Derived", AutoSize = true };
            button.Click += (_, _) => clicks++;
            Add(form, button);
        });

        host.Actions.Click(host.Context, "cmdDerived");

        Assert.Equal(1, host.Read(_ => clicks));
    }

    [Fact]
    public void Click_toggles_a_check_box()
    {
        int changes = 0;
        using FormHost host = new(form =>
        {
            CheckBox box = new() { Name = "chkIgnoreRules", Text = "Ignore rules", AutoSize = true };
            box.CheckedChanged += (_, _) => changes++;
            Add(form, box);
        });

        host.Actions.Click(host.Context, "chkIgnoreRules");

        Assert.True(host.Read<CheckBox, bool>("chkIgnoreRules", box => box.Checked));
        Assert.Equal(1, host.Read(_ => changes));
    }

    [Fact]
    public void Click_selects_a_radio_button_that_is_not_selected()
    {
        int changes = 0;
        int clicks = 0;
        using FormHost host = new(form =>
        {
            RadioButton male = new() { Name = "radMale", Text = "Male", AutoSize = true, Checked = true };
            RadioButton female = new() { Name = "radFemale", Text = "Female", AutoSize = true };
            female.CheckedChanged += (_, _) => changes++;
            female.Click += (_, _) => clicks++;
            Add(form, male, female);
        });

        host.Actions.Click(host.Context, "radFemale");

        Assert.True(host.Read<RadioButton, bool>("radFemale", radio => radio.Checked));
        Assert.False(host.Read<RadioButton, bool>("radMale", radio => radio.Checked));
        Assert.Equal(1, host.Read(_ => changes));
        Assert.Equal(1, host.Read(_ => clicks));
    }

    [Fact]
    public void Click_on_a_radio_button_that_is_selected_changes_nothing()
    {
        using FormHost host = new(form => Add(
            form,
            new RadioButton { Name = "radMale", Text = "Male", AutoSize = true, Checked = true },
            new RadioButton { Name = "radFemale", Text = "Female", AutoSize = true }));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => host.Actions.Click(host.Context, "radMale"));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.True(host.Read<RadioButton, bool>("radMale", radio => radio.Checked));
    }

    [Fact]
    public void SelectItem_opens_a_list_again_that_closed_before_its_item_was_found()
    {
        ComboBox combo = new() { Name = "cboList", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Alpha", "Beta" } };
        int opened = 0;
        combo.DropDown += (_, _) =>
        {
            // As when the window loses the foreground: the list is closed before anything can look into it.
            if (++opened == 1)
            {
                combo.BeginInvoke(() => combo.DroppedDown = false);
                combo.BeginInvoke(() => Thread.Sleep(200));
            }
        };
        using FormHost host = new(form => Add(form, combo));

        host.Actions.SelectItem(host.Context, "cboList", "Beta");

        Assert.Equal("Beta", host.Read<ComboBox, object?>("cboList", list => list.SelectedItem));
        Assert.False(host.Read<ComboBox, bool>("cboList", list => list.DroppedDown));
    }

    [Theory]
    [InlineData("ComboBox")]
    [InlineData("ListBox")]
    [InlineData("ListView")]
    [InlineData("TreeView")]
    public void SelectItem_selects_an_item(string type)
    {
        Control control = type switch
        {
            "ComboBox" => new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Commlink", "Armor" } },
            "ListBox" => new ListBox { Items = { "Commlink", "Armor" } },
            "ListView" => new ListView { View = View.List, Items = { "Commlink", "Armor" } },
            _ => new TreeView { Nodes = { "Commlink", "Armor" } },
        };
        control.Name = "lstGear";
        control.Size = new Size(200, 120);
        int events = 0;
        switch (control)
        {
            case ComboBox combo:
                combo.SelectedIndexChanged += (_, _) => events++;
                break;
            case ListBox box:
                box.SelectedIndexChanged += (_, _) => events++;
                break;
            case ListView view:
                view.SelectedIndexChanged += (_, _) => events++;
                break;
            case TreeView tree:
                tree.AfterSelect += (_, _) => events++;
                break;
        }

        using FormHost host = new(form => Add(form, control));
        host.Read(_ => events = 0);

        host.Actions.SelectItem(host.Context, "lstGear", "Armor");

        string? selected = host.Read<Control, string?>("lstGear", list => list switch
        {
            ComboBox combo => combo.SelectedItem as string,
            ListBox box => box.SelectedItem as string,
            ListView view => view.SelectedItems.Cast<ListViewItem>().SingleOrDefault()?.Text,
            TreeView tree => tree.SelectedNode?.Text,
            _ => null,
        });
        Assert.Equal("Armor", selected);
        Assert.True(host.Read(_ => events) > 0, "the control raised no selection event");
    }

    [Fact]
    public void SelectItem_of_the_selected_combo_box_item_changes_nothing_and_closes_the_drop_down()
    {
        using FormHost host = new(form => Add(form, new ComboBox
        {
            Name = "cboCategory",
            DropDownStyle = ComboBoxStyle.DropDownList,
            Items = { "Commlink", "Armor" },
            SelectedIndex = 1,
        }));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => host.Actions.SelectItem(host.Context, "cboCategory", "Armor"));

        Assert.Equal(ActionFailureKind.NoChange, error.Kind);
        Assert.False(host.Read<ComboBox, bool>("cboCategory", combo => combo.DroppedDown));
        Assert.Equal(1, host.Read<ComboBox, int>("cboCategory", combo => combo.SelectedIndex));
    }

    [Fact]
    public void ContextMenu_invokes_an_item_of_a_controls_menu_by_its_text_without_accelerators()
    {
        string? invoked = null;
        using FormHost host = new(form =>
        {
            ContextMenuStrip menu = new() { Name = "cmsGear" };
            menu.Items.Add(new ToolStripMenuItem("&Sell Item", null, (_, _) => invoked = "sell") { Name = "tsSell" });
            menu.Items.Add(new ToolStripMenuItem("&Delete", null, (_, _) => invoked = "delete") { Name = "tsDelete" });
            Add(form, new ListBox { Name = "lstGear", Items = { "Commlink" }, ContextMenuStrip = menu, Size = new Size(200, 120) });
        });
        host.Activate();

        host.Actions.ContextMenu(host.Context, "lstGear", "Sell Item");

        Assert.Equal("sell", host.Read(_ => invoked));
    }

    [Fact]
    public void ContextMenu_invokes_an_item_of_the_menu_code_gave_the_selected_tree_node()
    {
        string? invoked = null;
        using FormHost host = new(form =>
        {
            ContextMenuStrip gear = new() { Name = "cmsGear" };
            gear.Items.Add(new ToolStripMenuItem("Add as Plugin", null, (_, _) => invoked = "plugin") { Name = "tsGearAddAsPlugin" });
            TreeView tree = new() { Name = "treGear", Size = new Size(200, 120), HideSelection = false };
            TreeNode commlink = tree.Nodes.Add("Commlink");
            commlink.ContextMenuStrip = gear;
            tree.SelectedNode = commlink;
            Add(form, tree);
        });
        host.Activate();

        host.Actions.ContextMenu(host.Context, "treGear", "Add as Plugin");

        Assert.Equal("plugin", host.Read(_ => invoked));
    }

    [Theory]
    [InlineData(MessageBoxButtonRole.Yes, DialogResult.Yes)]
    [InlineData(MessageBoxButtonRole.No, DialogResult.No)]
    public void AnswerMessageBox_presses_the_button_of_its_role(MessageBoxButtonRole button, DialogResult expected)
    {
        DialogResult? answer = null;
        int spent = 0;
        using FormHost host = new(form => Add(form, Button("cmdImproveBOD", () =>
        {
            answer = MessageBox.Show(form, "Spend 10 Karma to improve Body?", "Confirm", MessageBoxButtons.YesNo);
            if (answer == DialogResult.Yes)
            {
                spent += 10;
            }
        })));

        host.Actions.Click(host.Context, "cmdImproveBOD");
        Assert.NotEqual(host.Handle, host.CurrentWindow());
        host.Actions.AnswerMessageBox(host.Context, button);

        Assert.Equal(expected, host.Read(_ => answer));
        Assert.Equal(expected == DialogResult.Yes ? 10 : 0, host.Read(_ => spent));
        Assert.Equal(host.Handle, host.CurrentWindow());
    }

    [Fact]
    public void AnswerMessageBox_with_no_message_box_open_fails_as_no_message_box()
    {
        using FormHost host = new(form => Add(form, Button("cmdImproveBOD", () => { })));

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.Yes));

        Assert.Equal(ActionFailureKind.NoMessageBox, error.Kind);
        Assert.Contains("'Hosted form' is not a message box", error.Message);
    }

    [Fact]
    public void AnswerMessageBox_on_a_dialog_that_is_no_message_box_fails_as_no_message_box()
    {
        using FormHost host = new(form => Add(form, Button("cmdOpen", () =>
        {
            using Form dialog = new() { Text = "Select Gear", StartPosition = FormStartPosition.CenterParent };
            dialog.Controls.Add(new Button { Name = "cmdOK", Text = "OK", DialogResult = DialogResult.OK });
            dialog.ShowDialog(form);
        })));
        host.Actions.Click(host.Context, "cmdOpen");

        IntPtr dialog = host.CurrentWindow();

        Assert.Equal(ActionFailureKind.NoMessageBox, FormHost.KindOf(() => host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.OK)));

        Assert.Equal(dialog, host.CurrentWindow());
        // UI Automation in this process does not reach a dialog that its own invoke opened, so the dialog is closed directly.
        Parity.Capture.Interop.NativeMethods.SendMessage(dialog, 0x0010, IntPtr.Zero, IntPtr.Zero);
        host.WaitUntilActive(host.Handle);
    }

    [Fact]
    public void AnswerMessageBox_with_a_button_the_box_lacks_fails_as_not_found_and_leaves_it_open()
    {
        DialogResult? answer = null;
        using FormHost host = new(form => Add(form, Button("cmdImproveBOD", () =>
            answer = MessageBox.Show(form, "Spend 10 Karma to improve Body?", "Confirm", MessageBoxButtons.YesNo))));
        host.Actions.Click(host.Context, "cmdImproveBOD");
        IntPtr box = host.CurrentWindow();

        ActionFailedException error = Assert.Throws<ActionFailedException>(() => host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.Cancel));

        Assert.Equal(ActionFailureKind.NotFound, error.Kind);
        Assert.Contains("has no enabled Cancel button", error.Message);
        Assert.Contains("(Yes)", error.Message);
        Assert.Equal(box, host.CurrentWindow());
        Assert.Null(host.Read(_ => answer));
        host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.No);
        Assert.Equal(DialogResult.No, host.Read(_ => answer));
    }

    [Fact]
    public void AnswerMessageBox_presses_OK_of_an_information_box()
    {
        DialogResult? answer = null;
        using FormHost host = new(form => Add(form, Button("cmdInfo", () => answer = MessageBox.Show(form, "Saved.", "Information"))));
        host.Actions.Click(host.Context, "cmdInfo");

        host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.OK);

        Assert.Equal(DialogResult.OK, host.Read(_ => answer));
    }

    [Fact]
    public void AnswerMessageBox_presses_OK_of_an_information_box_with_a_help_button()
    {
        DialogResult? answer = null;
        using FormHost host = new(form => Add(form, Button("cmdInfo", () => answer = MessageBox.Show(
            form, "Saved.", "Information", MessageBoxButtons.OK, MessageBoxIcon.Information, MessageBoxDefaultButton.Button1, (MessageBoxOptions)0, "parity-help.chm"))));
        host.Actions.Click(host.Context, "cmdInfo");

        host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.OK);

        Assert.Equal(DialogResult.OK, host.Read(_ => answer));
    }

    [Fact]
    public void Each_failure_has_its_kind()
    {
        using FormHost host = new(form =>
        {
            Add(
                form,
                new TextBox { Name = "txtName", Text = "Same" },
                new NumericUpDown { Name = "nudKarma", Maximum = 10 },
                new Label { Name = "lblName", Text = "Name", AutoSize = true },
                Button("cmdPlain", () => { }),
                new ListBox { Name = "lstGear", Items = { "Commlink" }, Size = new Size(200, 60) },
                new ComboBox { Name = "cboList", DropDownStyle = ComboBoxStyle.DropDownList, Items = { "Alpha" } },
                Button("cmdSlow", () => Thread.Sleep(DialogSafeCaller.Timeout + TimeSpan.FromSeconds(2))));
        });

        Assert.Equal(ActionFailureKind.NoChange, FormHost.KindOf(() => host.Actions.SetValue(host.Context, "txtName", "Same")));
        Assert.Equal(ActionFailureKind.NotFound, FormHost.KindOf(() => host.Actions.Click(host.Context, "cmdMissing")));
        Assert.Equal(ActionFailureKind.WrongType, FormHost.KindOf(() => host.Actions.Click(host.Context, "lblName")));
        Assert.Equal(ActionFailureKind.WrongType, FormHost.KindOf(() => host.Actions.SetValue(host.Context, "cmdPlain", "x")));
        Assert.Equal(ActionFailureKind.WrongType, FormHost.KindOf(() => host.Actions.SetValue(host.Context, "cboList", "Beta")));
        Assert.Equal(ActionFailureKind.NoItem, FormHost.KindOf(() => host.Actions.SelectItem(host.Context, "lstGear", "Armor")));
        Assert.Equal(ActionFailureKind.NoItem, FormHost.KindOf(() => host.Actions.SelectItem(host.Context, "cboList", "Beta")));
        Assert.False(host.Read<ComboBox, bool>("cboList", list => list.DroppedDown));
        Assert.Equal(ActionFailureKind.NoMessageBox, FormHost.KindOf(() => host.Actions.AnswerMessageBox(host.Context, MessageBoxButtonRole.OK)));
        Assert.Equal(ActionFailureKind.Other, FormHost.KindOf(() => host.Actions.SetValue(host.Context, "nudKarma", "50")));
        host.Activate();
        Assert.Equal(ActionFailureKind.NoMenu, FormHost.KindOf(() => host.Actions.ContextMenu(host.Context, "lstGear", "Sell Item")));
        Assert.Equal(ActionFailureKind.Timeout, FormHost.KindOf(() => host.Actions.Click(host.Context, "cmdSlow")));
    }

    [Fact]
    public void A_menu_without_the_item_fails_as_no_item()
    {
        using FormHost host = new(form =>
        {
            ContextMenuStrip menu = new() { Name = "cmsGear" };
            menu.Items.Add(new ToolStripMenuItem("&Delete") { Name = "tsDelete" });
            Add(form, new ListBox { Name = "lstGear", Items = { "Commlink" }, ContextMenuStrip = menu, Size = new Size(200, 120) });
        });
        host.Activate();

        Assert.Equal(ActionFailureKind.NoItem, FormHost.KindOf(() => host.Actions.ContextMenu(host.Context, "lstGear", "Sell Item")));
    }

    [Fact]
    public void A_window_that_closed_fails_as_window_gone()
    {
        IntPtr closed;
        using (FormHost gone = new(form => Add(form, Button("cmdAdd", () => { }))))
        {
            closed = gone.Handle;
        }

        Assert.Equal(ActionFailureKind.WindowGone, FormHost.KindOf(() => new ControlFinder().Find(() => closed, "cmdAdd")));
    }

    private static Button Button(string name, Action click)
    {
        Button button = new() { Name = name, Text = name, AutoSize = true };
        button.Click += (_, _) => click();
        return button;
    }

    /// <summary>Lays the controls out top to bottom, each on screen.</summary>
    private static void Add(Form form, params Control[] controls)
    {
        int top = 10;
        foreach (Control control in controls)
        {
            control.Location = new Point(10, top);
            if (control is TextBox or MaskedTextBox or RichTextBox or ComboBox or NumericUpDown)
            {
                control.Width = 200;
            }

            form.Controls.Add(control);
            top += Math.Max(control.Height, control.PreferredSize.Height) + 8;
        }
    }

    /// <summary>A button of a type of its own, derived from Button as some of the app's buttons are.</summary>
    private sealed class DerivedButton : Button;
}
