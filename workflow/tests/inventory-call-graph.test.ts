import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import { SetupError } from "../src/host/setup-error.js";
import { parseCodeFile, tokenize } from "../src/inventory/code-parser.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import { analyzeReach, isProvable } from "../src/inventory/reach.js";
import { checkScope, readScope, type Scope } from "../src/inventory/scope.js";
import type { SourceInventory } from "../src/inventory/source-inventory-document.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A designer file: `fields` as `[type, name]`, `body` the lines of `InitializeComponent`. */
function designer(name: string, fields: readonly (readonly [string, string])[], body: readonly string[]): string {
  return [
    "namespace Chummer", "{", `    partial class ${name}`, "    {", "        private void InitializeComponent()", "        {",
    ...body.map((line) => `            ${line}`),
    "        }", "",
    ...fields.map(([type, field]) => `        private System.Windows.Forms.${type} ${field};`),
    "    }", "}", "",
  ].join("\n");
}

function bind(control: string, event: string, handler: string): string {
  return `this.${control}.${event} += new System.EventHandler(this.${handler});`;
}

function form(name: string, members: string): string {
  return `using System;\nusing System.Windows.Forms;\n\nnamespace Chummer\n{\n    public partial class ${name} : Form\n    {\n${members}\n    }\n}\n`;
}

const sources: Readonly<Record<string, string>> = {
  "Chummer/frmMain.Designer.cs": designer("frmMain", [
    ["MenuStrip", "menuStrip"], ["ToolStripMenuItem", "mnuFileOpen"], ["ToolStripMenuItem", "mnuExit"], ["ToolStripMenuItem", "mnuCloseAll"], ["ToolStripMenuItem", "mnuHelpAbout"],
  ], [
    "this.menuStrip.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {",
    "this.mnuFileOpen,", "this.mnuExit,", "this.mnuCloseAll,", "this.mnuHelpAbout});",
    bind("mnuFileOpen", "Click", "mnuFileOpen_Click"), bind("mnuExit", "Click", "mnuExit_Click"),
    bind("mnuCloseAll", "Click", "mnuCloseAll_Click"), bind("mnuHelpAbout", "Click", "mnuHelpAbout_Click"),
    "this.Controls.Add(this.menuStrip);", "this.IsMdiContainer = true;", 'this.Name = "frmMain";',
  ]),
  "Chummer/frmMain.cs": form("frmMain", `
        public frmMain() { InitializeComponent(); }

        private void mnuFileOpen_Click(object sender, EventArgs e) { OpenCharacter(); }

        private void OpenCharacter()
        {
            frmCareer frmCharacter = new frmCareer();
            frmCharacter.MdiParent = this;
            frmCharacter.Show();
        }

        private void mnuExit_Click(object sender, EventArgs e) { this.Close(); }

        private void mnuCloseAll_Click(object sender, EventArgs e)
        {
            foreach (Form childForm in MdiChildren)
            {
                childForm.Close();
            }
        }

        private void mnuHelpAbout_Click(object sender, EventArgs e) { new frmAbout().ShowDialog(this); }`),
  "Chummer/frmCareer.Designer.cs": designer("frmCareer", [
    ["ToolStrip", "tsMain"], ["ToolStripButton", "tsbSave"], ["ToolStripButton", "tsbPrint"], ["MenuStrip", "menuStrip"], ["ToolStripMenuItem", "mnuFileSave"],
    ["ToolStripMenuItem", "mnuFileClose"], ["Button", "cmdKarmaGained"], ["Button", "cmdCheckUpdate"], ["Button", "cmdRefresh"], ["TreeView", "treQualities"],
    ["TreeView", "treGear"], ["ContextMenuStrip", "cmsQuality"], ["ToolStripMenuItem", "tsQualityNotes"], ["ContextMenuStrip", "cmsGear"], ["SaveFileDialog", "dlgSaveFile"],
  ], [
    "this.tsMain.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {", "this.tsbSave,", "this.tsbPrint});",
    "this.menuStrip.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {", "this.mnuFileSave,", "this.mnuFileClose});",
    "this.cmsQuality.Items.AddRange(new System.Windows.Forms.ToolStripItem[] {", "this.tsQualityNotes});",
    bind("tsbSave", "Click", "tsbSave_Click"), bind("tsbPrint", "Click", "tsbPrint_Click"), bind("mnuFileSave", "Click", "mnuFileSave_Click"),
    bind("mnuFileClose", "Click", "mnuFileClose_Click"), bind("cmdKarmaGained", "Click", "cmdKarmaGained_Click"),
    bind("cmdCheckUpdate", "Click", "cmdCheckUpdate_Click"), bind("cmdRefresh", "Click", "cmdRefresh_Click"),
    bind("tsQualityNotes", "Click", "tsQualityNotes_Click"),
    "this.Controls.Add(this.tsMain);", "this.Controls.Add(this.menuStrip);", "this.Controls.Add(this.cmdKarmaGained);", "this.Controls.Add(this.cmdCheckUpdate);",
    "this.Controls.Add(this.cmdRefresh);", "this.Controls.Add(this.treQualities);", "this.Controls.Add(this.treGear);", 'this.Name = "frmCareer";',
  ]),
  "Chummer/frmCareer.cs": form("frmCareer", `
        private CharacterViewModel _objViewModel = new CharacterViewModel();
        private Updater _objUpdater;

        public frmCareer() { InitializeComponent(); }

        private void tsbSave_Click(object sender, EventArgs e) { mnuFileSave_Click(sender, e); }

        private void mnuFileSave_Click(object sender, EventArgs e) { SaveCharacter(); }

        public bool SaveCharacter()
        {
            // A comment that names new frmAbout() and Process.Start("x") does nothing; nor does a string.
            string strText = "new frmAbout(); this.Close(); { not a brace";
            /* Neither does a block comment: } */
            char chrBrace = '}';
            return SaveCharacterAs();
        }

        public bool SaveCharacterAs()
        {
            if (dlgSaveFile.ShowDialog(this) == DialogResult.OK)
                return true;
            return false;
        }

        private void tsbPrint_Click(object sender, EventArgs e) { _objViewModel.Print(); }

        private void mnuFileClose_Click(object sender, EventArgs e) { this.Close(); }

        private void cmdKarmaGained_Click(object sender, EventArgs e)
        {
            frmExpense frmNewExpense = new frmExpense();
            frmNewExpense.ShowDialog(this);
            if (MessageBox.Show("Spend karma?", "Karma", MessageBoxButtons.YesNo) == DialogResult.No)
                return;
        }

        private void cmdCheckUpdate_Click(object sender, EventArgs e) { _objUpdater.Download(); }

        private void cmdRefresh_Click(object sender, EventArgs e) => Refresh();

        private new void Refresh() { }

        private void tsQualityNotes_Click(object sender, EventArgs e)
        {
            using (frmNotes frmItemNotes = new frmNotes())
                frmItemNotes.ShowDialog(this);
        }

        private void RefreshQualities()
        {
            TreeNode objNode = new TreeNode();
            objNode.ContextMenuStrip = cmsQuality;
            treGear.ContextMenuStrip = this.cmsGear;
        }`),
  "Chummer/frmExpense.Designer.cs": designer("frmExpense", [["Button", "cmdOK"]], [bind("cmdOK", "Click", "cmdOK_Click"), "this.Controls.Add(this.cmdOK);", 'this.Name = "frmExpense";']),
  "Chummer/frmExpense.cs": form("frmExpense", `
        private void cmdOK_Click(object sender, EventArgs e)
        {
            this.DialogResult = DialogResult.OK;
            this.Close();
        }`),
  "Chummer/frmNotes.Designer.cs": designer("frmNotes", [["TextBox", "txtNotes"]], ["this.Controls.Add(this.txtNotes);", 'this.Name = "frmNotes";']),
  "Chummer/frmNotes.cs": form("frmNotes", "        public frmNotes() { InitializeComponent(); }"),
  "Chummer/frmAbout.Designer.cs": designer("frmAbout", [["Label", "lblVersion"]], ["this.Controls.Add(this.lblVersion);", 'this.Name = "frmAbout";']),
  "Chummer/frmAbout.cs": form("frmAbout", "        public frmAbout() { InitializeComponent(); }"),
  "Chummer/CharacterViewModel.cs": `namespace Chummer
{
    public class CharacterViewModel
    {
        public void Print()
        {
            frmViewer frmViewCharacter = new frmViewer();
            frmViewCharacter.Show();
        }
    }
}
`,
  "Core/Updater.cs": `using System.Net;

namespace Chummer.Core
{
    internal sealed class Updater
    {
        public void Download()
        {
            HttpWebRequest objRequest = (HttpWebRequest)WebRequest.Create("http://example.invalid/");
        }

        public void Refresh() { WebClient objClient = new WebClient(); }
    }
}
`,
};

const fixtureScope: Scope = {
  path: "scope.json",
  sha256: "c".repeat(64),
  classes: {
    frmMain: { scope: "active", reason: "the main window" },
    frmCareer: { scope: "active", reason: "the career form" },
    frmExpense: { scope: "deferred", reason: "The expense dialog, opened by the karma buttons; reachable from the bindings that open it." },
    frmNotes: { scope: "deferred", reason: "The notes editor, opened from a node's Notes menu item; reachable from the bindings that open it." },
    frmAbout: { scope: "deferred", reason: "The About dialog, opened from the Help menu." },
  },
  deferredEvents: {},
};

function fixture(): SourceInventory {
  const root = mkdtempSync(join(tmpdir(), "inventory-calls-"));
  for (const [path, text] of Object.entries(sources)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return buildSourceInventory(root, Object.keys(sources));
}

const inventory = fixture();

function binding(id: string) {
  const found = inventory.classes.flatMap((item) => item.interactions).find((item) => item.id === id);
  ok(found !== undefined, `${id} is missing`);
  return found;
}

test("an effect three calls away from the handler is the binding's effect", () => {
  deepStrictEqual(binding("frmCareer.tsbSave.Click").effects, ["SaveFileDialog"]);
  deepStrictEqual(binding("frmCareer.mnuFileSave.Click").effects, ["SaveFileDialog"]);
  deepStrictEqual(binding("frmCareer.tsbSave.Click").opens, [], "comments and strings name no call");
});

test("an effect in another class is followed by the method's name", () => {
  deepStrictEqual(binding("frmCareer.tsbPrint.Click").effects, ["frmViewer"]);
  deepStrictEqual(binding("frmCareer.cmdCheckUpdate.Click").effects, ["HttpWebRequest"], "a network request");
});

test("a call resolves to the calling class's own method of that name first", () => {
  deepStrictEqual(binding("frmCareer.cmdRefresh.Click").effects, [], "Updater.Refresh, which creates a WebClient, is not followed");
});

test("closing the main form or a character form is an effect; a dialog closing itself is not", () => {
  deepStrictEqual(binding("frmCareer.mnuFileClose.Click").effects, ["Close"]);
  deepStrictEqual(binding("frmMain.mnuExit.Click").effects, ["Close"]);
  deepStrictEqual(binding("frmMain.mnuCloseAll.Click").effects, ["Close"]);
  deepStrictEqual(binding("frmExpense.cmdOK.Click").effects, []);
});

test("a binding records the forms it creates and whether it shows a message box", () => {
  const karma = binding("frmCareer.cmdKarmaGained.Click");
  deepStrictEqual([karma.opens, karma.prompts, karma.effects], [["frmExpense"], true, []]);
  deepStrictEqual(binding("frmMain.mnuHelpAbout.Click").opens, ["frmAbout"]);
  deepStrictEqual(binding("frmMain.mnuFileOpen.Click").opens, ["frmCareer"]);
  equal(binding("frmCareer.tsbSave.Click").prompts, false);
});

test("a menu the code assigns to tree nodes belongs to every tree view of the class, not one the code assigns to a control", () => {
  const career = inventory.classes.find((item) => item.name === "frmCareer")!;
  const control = (name: string) => career.controls.find((item) => item.name === name)!;
  deepStrictEqual([control("treQualities").nodeMenus, control("treGear").nodeMenus], [["cmsQuality"], ["cmsQuality"]]);
  deepStrictEqual(control("cmdKarmaGained").nodeMenus, []);
  deepStrictEqual([control("cmdKarmaGained").formsType, control("dlgSaveFile").formsType], ["Button", "SaveFileDialog"]);
  ok(isProvable(career, binding("frmCareer.tsQualityNotes.Click")), "an item of a node menu can be invoked");
  ok(!isProvable(career, binding("frmCareer.tsbSave.Click")), "a tool strip button takes no action");
});

test("a menu assigned in code goes to a class's only tree view", () => {
  const root = mkdtempSync(join(tmpdir(), "inventory-menus-"));
  const files: Record<string, string> = {
    "Chummer/frmSelectGear.Designer.cs": designer("frmSelectGear", [["TreeView", "treGear"], ["ContextMenuStrip", "cmsGear"], ["ListBox", "lstCategory"]],
      ["this.Controls.Add(this.treGear);", "this.Controls.Add(this.lstCategory);"]),
    "Chummer/frmSelectGear.cs": form("frmSelectGear", "        private void Build(TreeNode nodGear) { nodGear.Nodes[0].ContextMenuStrip = cmsGear; }"),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const gear = buildSourceInventory(root, Object.keys(files)).classes[0]!;
  deepStrictEqual(gear.controls.map((item) => [item.name, item.nodeMenus]), [["treGear", ["cmsGear"]], ["cmsGear", []], ["lstCategory", []]]);
});

test("a dialog a provable, safe binding opens is reachable, and the unsafe bindings are deferred with their reason", () => {
  const reach = analyzeReach(inventory, fixtureScope.classes, fixtureScope.deferredEvents);
  deepStrictEqual([...reach.reachable], [["frmExpense", ["frmCareer.cmdKarmaGained.Click"]], ["frmNotes", ["frmCareer.tsQualityNotes.Click"]]]);
  deepStrictEqual(Object.fromEntries(reach.unsafe), {
    "frmCareer.mnuFileClose.Click": "unsafe: Close",
    "frmCareer.mnuFileSave.Click": "unsafe: SaveFileDialog",
    "frmCareer.tsbSave.Click": "unsafe: SaveFileDialog",
    "frmCareer.tsbPrint.Click": "unsafe: frmViewer",
    "frmCareer.cmdCheckUpdate.Click": "unsafe: HttpWebRequest",
    "frmMain.mnuExit.Click": "unsafe: Close",
    "frmMain.mnuCloseAll.Click": "unsafe: Close",
    "frmMain.mnuHelpAbout.Click": "unsafe: opens frmAbout",
  });

  const manifest = buildCoverageManifest({ inventory, scope: fixtureScope, scopePath: fixtureScope.path, plan: [], runs: [] });
  const summary = (name: string) => manifest.classes.find((item) => item.name === name)!;
  deepStrictEqual([summary("frmExpense").scope, summary("frmExpense").entries], ["reachable", ["frmCareer.cmdKarmaGained.Click"]]);
  deepStrictEqual([summary("frmAbout").scope, summary("frmAbout").entries], ["deferred", []]);
  equal(manifest.totals.reachableClasses, 2);
  const status = (id: string) => manifest.controls.find((item) => item.id === id)?.status;
  deepStrictEqual([status("frmExpense.cmdOK"), status("frmNotes.txtNotes"), status("frmAbout.lblVersion")], ["unobserved", "unobserved", "deferred"]);
  const interaction = (id: string) => manifest.interactions.find((item) => item.id === id)!;
  deepStrictEqual(interaction("frmExpense.cmdOK.Click").status, "unexercised");
  deepStrictEqual(interaction("frmCareer.tsbSave.Click"), {
    id: "frmCareer.tsbSave.Click", class: "frmCareer", target: "tsbSave", event: "Click", handler: "tsbSave_Click",
    handlerFile: "Chummer/frmCareer.cs", handlerLine: interaction("frmCareer.tsbSave.Click").handlerLine, status: "deferred", reason: "unsafe: SaveFileDialog",
  });
  deepStrictEqual(interaction("frmMain.mnuHelpAbout.Click"), { ...interaction("frmMain.mnuHelpAbout.Click"), status: "deferred", reason: "unsafe: opens frmAbout" });
});

test("an unsafe binding opens nothing reachable, and a dialog only an unsafe binding opens stays deferred", () => {
  const scope = { ...fixtureScope.classes, frmCareer: { scope: "deferred" as const, reason: "not under test" } };
  const reach = analyzeReach(inventory, scope, {});
  deepStrictEqual([...reach.reachable.keys()], [], "frmCareer's bindings no longer count");
  equal(reach.unsafe.get("frmMain.mnuFileOpen.Click"), "unsafe: opens frmCareer");
});

test("a reachable class deferred because no case opens it is refused, naming it and a binding that opens it", () => {
  const refused: Scope = { ...fixtureScope, classes: { ...fixtureScope.classes, frmExpense: { scope: "deferred", reason: "A dialog opened by a character form's button; no case opens it." } } };
  throws(() => checkScope(refused, inventory, "scope.json"),
    (error: unknown) => error instanceof SetupError && /scope\.json .*frmExpense \(opened by frmCareer\.cmdKarmaGained\.Click\)/.test(error.message));
  const unreached: Scope = { ...fixtureScope, classes: { ...fixtureScope.classes, frmAbout: { scope: "deferred", reason: "The About dialog; no case opens it." } } };
  equal(checkScope(unreached, inventory, "scope.json").reachable.has("frmAbout"), false, "nothing provable opens frmAbout, so its deferral stands");
});

test("the code parser reads methods, expression bodies, nested classes and fields, and fails an unbalanced brace", () => {
  const file = parseCodeFile("Chummer/Sample.cs", `namespace Chummer
{
    [Serializable]
    public class Outer : Base, IThing
    {
        private System.Windows.Forms.SaveFileDialog dlgSave, dlgOther;
        public int Count { get { return Compute(1); } }
        public T Get<T>(string strName) where T : class { return Lookup<T>(strName); }
        private int Twice(int intValue) => Compute(intValue) * 2;
        private class Inner
        {
            public void Run() { var objItems = new[] { 1, 2 }; Helper(@"verbatim ""}"" text"); }
        }
    }
}
`);
  deepStrictEqual(file.classes.map((item) => [item.name, item.bases, [...item.fields]]), [
    ["Outer", ["Base", "IThing"], [["dlgSave", "SaveFileDialog"], ["dlgOther", "SaveFileDialog"]]],
    ["Inner", [], []],
  ]);
  deepStrictEqual(file.methods.map((method) => `${method.className}.${method.name}`).sort(), ["Inner.Run", "Outer.Get", "Outer.Twice"]);
  throws(() => parseCodeFile("Chummer/Broken.cs", "class Broken { void Run() { }"), /Chummer\/Broken\.cs:1: a brace is not closed/);
  throws(() => parseCodeFile("Chummer/Broken.cs", "class Broken { }\n}"), /Broken\.cs:2: a closing brace has no opening brace/);
  throws(() => tokenize("Chummer/Broken.cs", 'string s = "open;\n'), /Broken\.cs:1: a string is not closed on its line/);
});

test("a handler the code parser cannot find fails the inventory", () => {
  const root = mkdtempSync(join(tmpdir(), "inventory-handler-"));
  const files: Record<string, string> = {
    "Chummer/frmOdd.Designer.cs": designer("frmOdd", [["Button", "cmdGo"]], [bind("cmdGo", "Click", "cmdGo_Click"), "this.Controls.Add(this.cmdGo);"]),
    // The designer parser finds `void cmdGo_Click(` in a comment, the code parser finds no such method.
    "Chummer/frmOdd.cs": form("frmOdd", "        // private void cmdGo_Click(object sender, EventArgs e) { }"),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  throws(() => buildSourceInventory(root, Object.keys(files)), (error: unknown) => error instanceof SetupError && /no method cmdGo_Click in the class frmOdd/.test(error.message));
});

test("the app's own source: effects, prompts, opened dialogs, node menus and the committed scope's reachable classes", () => {
  const app = buildSourceInventory(repositoryRoot, compiledSourcePaths(repositoryRoot, processGit(repositoryRoot)));
  const find = (id: string) => app.classes.flatMap((item) => item.interactions).find((item) => item.id === id);
  ok(find("frmCareer.tsbSave.Click")?.effects.includes("SaveFileDialog"));
  ok(find("frmCareer.tsbPrint.Click")?.effects.includes("frmViewer"));
  ok(find("frmCareer.mnuFileClose.Click")?.effects.includes("Close"));
  deepStrictEqual(find("frmCareer.cmdKarmaGained.Click")?.effects, []);
  ok(find("frmCareer.cmdKarmaGained.Click")?.opens.includes("frmExpense"));
  equal(find("frmCareer.cmdKarmaGained.Click")?.prompts, true);
  ok(find("frmCareer.cmdAddGear.Click")?.opens.includes("frmSelectGear"));
  ok(app.classes.find((item) => item.name === "frmUpdate")!.interactions.some((item) => item.effects.includes("WebClient") || item.effects.includes("HttpWebRequest")));
  const career = app.classes.find((item) => item.name === "frmCareer")!;
  ok(career.controls.find((item) => item.name === "treQualities")?.nodeMenus.includes("cmsQuality"));

  const path = join(repositoryRoot, "parity", "inventory", "scope.json");
  const reach = checkScope(readScope(path), app, path);
  ok(reach.reachable.get("frmExpense")?.includes("frmCareer.cmdKarmaGained.Click"));
  ok(reach.reachable.has("frmSelectQuality"));
  for (const name of ["frmAbout", "frmUpdate", "frmViewer", "frmPrintMultiple", "frmExport", "frmOptions"]) equal(reach.reachable.has(name), false, `${name} stays deferred`);
  ok(reach.unsafe.get("frmCareer.tsbSave.Click")?.startsWith("unsafe: "));
});
