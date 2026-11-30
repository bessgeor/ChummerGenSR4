import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { CaptureResults } from "../../contracts/generated/typescript/parity-capture-results.js";
import type { ExecutionCoverage } from "../../contracts/generated/typescript/parity-execution-coverage.js";
import type { UiNode } from "../../contracts/generated/typescript/parity-ui-tree.js";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import { isProven, proveScenarios, scenarioYield } from "../src/discovery/proof.js";
import { coverageAfter } from "../src/discovery/discovery-document.js";
import { computeTargets, countedPrompts, isCovered, promptProofId } from "../src/discovery/targets.js";
import { SetupError } from "../src/host/setup-error.js";
import { tokenize } from "../src/inventory/code-parser.js";
import { buildCoverageManifest, type PlannedCaptures } from "../src/inventory/coverage-manifest.js";
import { CoverageManifestSchema, type CoverageManifest } from "../src/inventory/coverage-manifest-document.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import type { Scope } from "../src/inventory/scope.js";
import { SourceInventorySchema, type SourceInventory } from "../src/inventory/source-inventory-document.js";
import { readLanguageStrings } from "../src/inventory/language-strings.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";
import { messageBoxTexts, promptMatches } from "../src/inventory/tree-matching.js";
import { nodes, scratch, writeRun, type CaseSpec } from "./inventory-fixtures.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const notEnoughKarma = "You do not have enough Karma for this expense.";
const confirmKarma = "Are you sure you want to spend Karma on improving {0} to {1} for {2} Karma?";
const deleteContact = "Are you sure you want to delete this Contact?";

function designer(name: string, buttons: readonly string[], handlers: readonly (readonly [string, string])[]): string {
  return [
    "namespace Chummer", "{", `    partial class ${name}`, "    {", "        private void InitializeComponent()", "        {",
    ...buttons.map((button) => `            this.${button} = new System.Windows.Forms.Button();`),
    ...handlers.map(([button, handler]) => `            this.${button}.Click += new System.EventHandler(this.${handler});`),
    ...buttons.map((button) => `            this.Controls.Add(this.${button});`),
    `            this.Name = "${name}";`,
    "        }", "",
    ...buttons.map((button) => `        private System.Windows.Forms.Button ${button};`),
    "    }", "}", "",
  ].join("\n");
}

function form(name: string, members: string): string {
  return `using System;\nusing System.Windows.Forms;\n\nnamespace Chummer\n{\n    public partial class ${name} : Form\n    {\n${members}\n    }\n}\n`;
}

function languageFile(strings: readonly (readonly [string, string])[]): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<chummer>\n\t<strings>\n${strings.map(([key, text]) => `\t\t<string>\n\t\t\t<key>${key}</key>\n\t\t\t<text>${text}</text>\n\t\t</string>\n`).join("")}\t</strings>\n</chummer>\n`;
}

/** A source tree under a new folder, with the English language file when `strings` are given. */
function sourceRoot(files: Readonly<Record<string, string>>, strings?: readonly (readonly [string, string])[]): { root: string; paths: string[] } {
  const root = mkdtempSync(join(tmpdir(), "inventory-prompts-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  if (strings !== undefined) {
    mkdirSync(join(root, "bin", "lang"), { recursive: true });
    writeFileSync(join(root, "bin", "lang", "en-us.xml"), `﻿${languageFile(strings)}`);
  }
  return { root, paths: Object.keys(files) };
}

/**
 * The career form: the body button warns without karma and else asks to confirm the expense through a method whose text is
 * a parameter; the delete button asks one question; the note button shows a literal joined with a computed name.
 */
const careerSources: Readonly<Record<string, string>> = {
  "Chummer/frmCareer.Designer.cs": designer("frmCareer", ["cmdImproveBOD", "cmdDelete", "cmdNote"], [
    ["cmdImproveBOD", "cmdImproveBOD_Click"], ["cmdDelete", "cmdDelete_Click"], ["cmdNote", "cmdNote_Click"],
  ]),
  "Chummer/frmCareer.cs": form("frmCareer", `
        private int _intKarma;

        public frmCareer() { InitializeComponent(); }

        private void cmdImproveBOD_Click(object sender, EventArgs e)
        {
            int intKarmaCost = 20;
            if (intKarmaCost > _intKarma)
            {
                MessageBox.Show(LanguageManager.Instance.GetString("Message_NotEnoughKarma"), LanguageManager.Instance.GetString("MessageTitle_NotEnoughKarma"), MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            if (!ConfirmKarmaExpense(LanguageManager.Instance.GetString("Message_ConfirmKarmaExpense").Replace("{0}", "BOD").Replace("{1}", "4").Replace("{2}", intKarmaCost.ToString())))
                return;
            _intKarma -= intKarmaCost;
        }

        public bool ConfirmKarmaExpense(string strMessage)
        {
            return MessageBox.Show(strMessage, LanguageManager.Instance.GetString("MessageTitle_ConfirmKarmaExpense"), MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
        }

        private void cmdDelete_Click(object sender, EventArgs e)
        {
            if (MessageBox.Show(LanguageManager.Instance.GetString("Message_DeleteContact"), "Delete", MessageBoxButtons.YesNo) == DialogResult.No)
                return;
        }

        private void cmdNote_Click(object sender, EventArgs e)
        {
            string strName = Text;
            MessageBox.Show(this, "Saved " + strName + ".");
        }`),
};

const careerStrings: readonly (readonly [string, string])[] = [
  ["Message_NotEnoughKarma", notEnoughKarma], ["Message_ConfirmKarmaExpense", confirmKarma], ["Message_DeleteContact", deleteContact],
  ["MessageTitle_NotEnoughKarma", "Not Enough Karma"], ["MessageTitle_ConfirmKarmaExpense", "Confirm Karma Expense"],
];

function careerInventory(): SourceInventory {
  const { root, paths } = sourceRoot(careerSources, careerStrings);
  return SourceInventorySchema.parse(buildSourceInventory(root, paths));
}

const inventory = careerInventory();

function binding(id: string) {
  const found = inventory.classes.flatMap((item) => item.interactions).find((item) => item.id === id);
  ok(found !== undefined, `${id} is missing`);
  return found;
}

test("a binding records each message box its code can show by language string, a parameter followed back to its argument", () => {
  deepStrictEqual(binding("frmCareer.cmdImproveBOD.Click").prompts, [
    { id: "Message_ConfirmKarmaExpense", text: confirmKarma, keys: ["Message_ConfirmKarmaExpense"], ambiguous: false },
    { id: "Message_NotEnoughKarma", text: notEnoughKarma, keys: ["Message_NotEnoughKarma"], ambiguous: false },
  ]);
  deepStrictEqual(binding("frmCareer.cmdDelete.Click").prompts, [{ id: "Message_DeleteContact", text: deleteContact, keys: ["Message_DeleteContact"], ambiguous: false }]);
});

test("string literals keep their values, escapes and doubled quotes decoded; an interpolated string has none", () => {
  const values = tokenize("x.cs", String.raw`a("Tab\tend\n\"q\"\u0041\U0001F600", @"C:\dir ""v""", $"{x} y");`).filter((token) => token.kind === "literal").map((token) => token.value);
  deepStrictEqual(values, ["Tab\tend\n\"q\"A\u{1F600}", "C:\\dir \"v\"", undefined]);
});

test("a literal joined with a computed part records the literal text and stands for the computed part; an owner window comes first", () => {
  deepStrictEqual(binding("frmCareer.cmdNote.Click").prompts, [{ id: "\"Saved \" + strName + \".\"", text: "Saved {…}.", keys: [], ambiguous: false }]);
});

test("a parameter no reached call passes, such as a handler's own, is a computed part, and a text of computed parts alone has no text", () => {
  const { root, paths } = sourceRoot({
    "Chummer/frmOdd.Designer.cs": designer("frmOdd", ["cmdGo"], [["cmdGo", "cmdGo_Click"]]),
    "Chummer/frmOdd.cs": form("frmOdd", `
        private void cmdGo_Click(object sender, EventArgs e) { Show(sender.ToString()); MessageBox.Show(e.ToString()); }

        private void Show(string strText) { MessageBox.Show(strText); }`),
  });
  const odd = buildSourceInventory(root, paths).classes[0]!.interactions[0]!;
  deepStrictEqual(odd.prompts, [{ id: "e.ToString()", text: null, keys: [], ambiguous: false }, { id: "sender.ToString()", text: null, keys: [], ambiguous: false }]);
});

test("a name the method assigns is each assigned text; type arguments and a constructor's initializer keep the argument positions", () => {
  const { root, paths } = sourceRoot({
    "Chummer/frmOdd.Designer.cs": designer("frmOdd", ["cmdGo", "cmdNew"], [["cmdGo", "cmdGo_Click"], ["cmdNew", "cmdNew_Click"]]),
    "Chummer/frmOdd.cs": form("frmOdd", `
        private void cmdGo_Click(object sender, EventArgs e)
        {
            string strMessage = LanguageManager.Instance.GetString("Message_First");
            if (sender == null)
                strMessage = "Second";
            MessageBox.Show(strMessage);
            Tell(new Dictionary<string, int>(), LanguageManager.Instance.GetString("Message_Third"));
        }

        private void Tell(object objOwner, string strText) { MessageBox.Show(strText); }

        private void cmdNew_Click(object sender, EventArgs e) { frmNote frmNew = new frmNote("Fourth"); }`),
    "Chummer/frmNote.cs": `namespace Chummer\n{\n    public class frmNote\n    {\n        public frmNote(string strText) : this("Title", strText) { MessageBox.Show(strText); }\n\n        public frmNote(string strTitle, string strBody) { }\n    }\n}\n`,
  }, [["Message_First", "First"], ["Message_Third", "Third"]]);
  const odd = buildSourceInventory(root, paths).classes.find((item) => item.name === "frmOdd")!;
  const prompts = (id: string) => odd.interactions.find((item) => item.id === id)!.prompts.map((prompt) => [prompt.id, prompt.text]);
  deepStrictEqual(prompts("frmOdd.cmdGo.Click"), [["\"Second\"", "Second"], ["Message_First", "First"], ["Message_Third", "Third"]]);
  deepStrictEqual(prompts("frmOdd.cmdNew.Click"), [["\"Fourth\"", "Fourth"]]);
});

test("a prompt whose language string the English language file does not hold fails the inventory, naming the key and the method", () => {
  const { root, paths } = sourceRoot({
    "Chummer/frmOdd.Designer.cs": designer("frmOdd", ["cmdGo"], [["cmdGo", "cmdGo_Click"]]),
    "Chummer/frmOdd.cs": form("frmOdd", `
        private void cmdGo_Click(object sender, EventArgs e) { Warn(); }

        private void Warn() { MessageBox.Show(LanguageManager.Instance.GetString("Message_Missing")); }`),
  }, [["Message_Other", "Other"]]);
  throws(() => buildSourceInventory(root, paths), (error: unknown) => error instanceof SetupError
    && /Chummer\/frmOdd\.cs:\d+: frmOdd\.Warn shows the language string Message_Missing/.test(error.message) && /en-us\.xml does not hold it/.test(error.message));
});

/** A form whose one button runs `cmdGo_Click` of the members given, with other files and language strings. */
function oddForm(members: string, others: Readonly<Record<string, string>> = {}, strings?: readonly (readonly [string, string])[]) {
  return sourceRoot({ "Chummer/frmOdd.Designer.cs": designer("frmOdd", ["cmdGo"], [["cmdGo", "cmdGo_Click"]]), "Chummer/frmOdd.cs": form("frmOdd", members), ...others }, strings);
}

function oddPrompts(source: { root: string; paths: string[] }) {
  return SourceInventorySchema.parse(buildSourceInventory(source.root, source.paths)).classes.find((item) => item.name === "frmOdd")!.interactions[0]!.prompts;
}

/** A message a method starts with one language string and adds further lines to, as the app's requirement boxes do. */
const appending = `
        private void cmdGo_Click(object sender, EventArgs e)
        {
            string strMessage = LanguageManager.Instance.GetString("Message_Requirements");
            if (sender == null)
                strMessage += "\\n\\t" + LanguageManager.Instance.GetString("Message_Essence");
            if (e == null)
                strMessage += "\\n\\t" + LanguageManager.Instance.GetString("Message_Stimulator").Replace("{0}", "one");
            MessageBox.Show(strMessage);
        }`;
const appendingStrings: readonly (readonly [string, string])[] = [
  ["Message_Requirements", "Requirements not met:"], ["Message_Essence", "Essence below 0"], ["Message_Stimulator", "{0} stimulator"],
];

test("what a method adds to a message with += follows the text it starts with, and the added language strings are among its keys", () => {
  const found = oddPrompts(oddForm(appending, {}, appendingStrings));
  deepStrictEqual(found, [{
    id: "Message_Requirements + …", text: "Requirements not met:{…}", keys: ["Message_Requirements", "Message_Essence", "Message_Stimulator"], ambiguous: false,
  }]);
  ok(promptMatches(found[0]!.text, "Requirements not met:\r\n\tEssence below 0\r\n\tone stimulator"), "the box with both lines");
  ok(promptMatches(found[0]!.text, "Requirements not met:"), "the box with none");
  ok(!promptMatches(found[0]!.text, "Something else."));
});

test("an added language string the language file does not hold fails the inventory", () => {
  const { root, paths } = oddForm(appending, {}, appendingStrings.filter(([key]) => key !== "Message_Stimulator"));
  throws(() => buildSourceInventory(root, paths), (error: unknown) => error instanceof SetupError && /frmOdd\.cmdGo_Click shows the language string Message_Stimulator/.test(error.message));
});

test("what a helper adds to its parameter follows each text passed to it", () => {
  const found = oddPrompts(oddForm(`
        private void cmdGo_Click(object sender, EventArgs e) { Tell("First"); Tell("Second"); }

        private void Tell(string strText) { strText += Text; MessageBox.Show(strText); }`));
  deepStrictEqual(found.map((prompt) => [prompt.id, prompt.text]), [["\"First\" + …", "First{…}"], ["\"Second\" + …", "Second{…}"]]);
});

test("a name filled with .Replace calls is still followed to the language strings assigned to it, as an argument or as the shown text", () => {
  const found = oddPrompts(oddForm(`
        private void cmdGo_Click(object sender, EventArgs e)
        {
            string strMessage = LanguageManager.Instance.GetString("Message_Join");
            if (sender == null)
                strMessage = LanguageManager.Instance.GetString("Message_Leave");
            Confirm(strMessage.Replace("{0}", e.ToString()).Replace("{1}", Name));
            string strOwn = "Own {0}.";
            MessageBox.Show((strOwn).Replace("{0}", Name));
        }

        private void Confirm(string strText) { MessageBox.Show(strText); }`, {}, [["Message_Join", "Join for {0}?"], ["Message_Leave", "Leave for {0}?"]]));
  deepStrictEqual(found.map((prompt) => [prompt.id, prompt.text]), [["\"Own {0}.\"", "Own {0}."], ["Message_Join", "Join for {0}?"], ["Message_Leave", "Leave for {0}?"]]);
});

test("a text without a letter or digit of its own has none, so no message box proves it", () => {
  const found = oddPrompts(oddForm(`
        private void cmdGo_Click(object sender, EventArgs e)
        {
            Exception ex = null;
            MessageBox.Show(ex.Message + "\\n" + ex.StackTrace);
            MessageBox.Show("" + Text);
            MessageBox.Show("{0}: " + Name);
            string strLines = "";
            strLines += Text;
            MessageBox.Show(strLines);
        }`));
  deepStrictEqual(found.map((prompt) => prompt.text), [null, null, null, null]);
});

test("names passed on through many call sites are each read once, and names that pass each other on keep every text", () => {
  const depth = 40;
  const chain = Array.from({ length: depth }, (_, index) => (index + 1 < depth
    ? `        private void Step${index}(string strText) { Step${index + 1}(strText); Step${index + 1}(strText); }`
    : `        private void Step${index}(string strText) { MessageBox.Show(strText); }`)).join("\n");
  const found = oddPrompts(oddForm(`
        private void cmdGo_Click(object sender, EventArgs e) { Step0("Deep"); Ping("Ping"); }

        private void Ping(string strText) { MessageBox.Show(strText); Pong(strText); }

        private void Pong(string strAnswer) { Ping(strAnswer); strAnswer += "!"; Ping(strAnswer); MessageBox.Show(strAnswer); }
${chain}`));
  deepStrictEqual(found.map((prompt) => prompt.id), ["\"Deep\"", "\"Ping\"", "\"Ping\" + …"]);
});

/** Two classes that each define `Load` with a message box, one of them also a method only it defines. */
const loading: Readonly<Record<string, string>> = {
  "Chummer/Settings.cs": `namespace Chummer\n{\n    public class Settings\n    {\n        public void Load(string strName) { MessageBox.Show("No settings."); MessageBox.Show("Shared."); }\n    }\n}\n`,
  "Chummer/Language.cs": `namespace Chummer\n{\n    public class Language\n    {\n        public void Load(string strName) { MessageBox.Show("No language."); }\n\n        public void Confirm() { MessageBox.Show("Confirmed by its one class."); }\n    }\n}\n`,
};

test("a prompt reached only through a name several classes define is ambiguous and asks for nothing", () => {
  const found = oddPrompts(oddForm(`
        private void cmdGo_Click(object sender, EventArgs e)
        {
            XmlDocument objDocument = new XmlDocument();
            objDocument.Load("a.xml");
            _objLanguage.Confirm();
            MessageBox.Show("Delete?");
            MessageBox.Show("Shared.");
        }`, loading));
  deepStrictEqual(found.map((prompt) => [prompt.text, prompt.ambiguous]), [
    ["Confirmed by its one class.", false], ["Delete?", false], ["No language.", true], ["No settings.", true], ["Shared.", false],
  ]);
  deepStrictEqual(countedPrompts(found).map((prompt) => prompt.text), ["Confirmed by its one class.", "Delete?", "Shared."]);
});

/** A tree of the career form with its buttons. */
function careerTree(): UiNode[] {
  return nodes([["frmMain", null], ["65538", 0], ["frmCareer", 1], ["cmdImproveBOD", 2], ["cmdDelete", 2], ["cmdNote", 2]]);
}

/** A message box as the capture runner records it: a standard dialog with its text and its buttons. */
function messageBoxTree(text: string, buttons: readonly string[] = ["OK"]): UiNode[] {
  return nodes([
    ["", null, { name: "Chummer", controlType: "ControlType.Window", className: "#32770" }],
    ["65535", 0, { name: text, controlType: "ControlType.Text", className: "Static" }],
    ...buttons.map((button, index): [string, number, Partial<UiNode>] => [String(index + 1), 0, { name: button, controlType: "ControlType.Button", className: "Button" }]),
  ]);
}

const scope: Scope = { path: "parity/inventory/scope.json", sha256: "b".repeat(64), classes: { frmCareer: { scope: "active", reason: "career form" } }, deferredEvents: {} };

function plan(cases: readonly CaseSpec[]): PlannedCaptures[] {
  return cases.map((item) => ({ name: item.case, mode: "career", captures: item.captures.map((capture) => capture.capture) }));
}

function manifest(cases: readonly CaseSpec[]): CoverageManifest {
  const run = writeRun(scratch(), "run-1", cases);
  return CoverageManifestSchema.parse(buildCoverageManifest({ inventory, scope, scopePath: scope.path, plan: plan(cases), runs: [readRunObservation(run)] }));
}

/** Clicks the body button with too little karma, answers the warning, then clicks the delete button, which shows nothing here. */
const noKarma: CaseSpec = {
  case: "career-a",
  actions: [
    { action: "capture:before", outcome: "performed" },
    { action: "click:cmdImproveBOD", outcome: "performed" },
    { action: "wait:200", outcome: "performed" },
    { action: "capture:no-karma", outcome: "performed" },
    { action: "answerMessageBox:OK", outcome: "performed" },
    { action: "capture:back", outcome: "performed" },
    { action: "click:cmdDelete", outcome: "performed" },
    { action: "capture:deleted", outcome: "performed" },
  ],
  captures: [
    { capture: "before", outcome: "performed", tree: careerTree() },
    { capture: "no-karma", outcome: "performed", tree: messageBoxTree(notEnoughKarma) },
    { capture: "back", outcome: "performed", tree: careerTree() },
    { capture: "deleted", outcome: "performed", tree: careerTree() },
  ],
};

/** Clicks the body button with karma and captures its confirmation with the filled-in placeholders. */
const confirmation: CaseSpec = {
  case: "career-b",
  actions: [
    { action: "capture:before", outcome: "performed" },
    { action: "click:cmdImproveBOD", outcome: "performed" },
    { action: "capture:confirm", outcome: "performed" },
    { action: "answerMessageBox:Yes", outcome: "performed" },
  ],
  captures: [
    { capture: "before", outcome: "performed", tree: careerTree() },
    { capture: "confirm", outcome: "performed", tree: messageBoxTree("Are you sure you want to spend Karma on improving BOD to 4 for 20 Karma?", ["Yes", "No"]) },
  ],
};

function interaction(result: CoverageManifest, id: string) {
  return result.interactions.find((item) => item.id === id)!;
}

test("a message box tree's texts are its dialog's text elements, and a prompt matches them with its placeholders and computed parts as any text", () => {
  deepStrictEqual(messageBoxTexts(messageBoxTree(notEnoughKarma)), [notEnoughKarma]);
  deepStrictEqual(messageBoxTexts(careerTree()), []);
  ok(promptMatches(confirmKarma, "Are you sure you want to spend Karma on improving BOD to 4 for 20 Karma?"));
  ok(promptMatches("Line one\nline two.", "Line one\r\nline two."), "line breaks are whitespace");
  ok(promptMatches("Saved {…}.", "Saved Ann."));
  ok(!promptMatches(confirmKarma, notEnoughKarma));
  ok(!promptMatches("Saved {…}.", "Saved Ann. Again"), "the whole text must match");
  ok(!promptMatches(null, "anything"));
  ok(promptMatches("Spend {1} Karma on removing {0}?", "Spend 5 Karma on removing ?"), "an empty fill");
  ok(promptMatches("a {0} b", "a b"), "an empty fill between two spaces");
});

test("a prompt is proved from the tree of the capture after the acting action that proved its binding", () => {
  const result = manifest([noKarma]);
  const body = interaction(result, "frmCareer.cmdImproveBOD.Click");
  equal(body.status, "exercised");
  deepStrictEqual(body.prompts, [
    { id: "Message_ConfirmKarmaExpense", text: confirmKarma, ambiguous: false, status: "unproved" },
    { id: "Message_NotEnoughKarma", text: notEnoughKarma, ambiguous: false, status: "proved", proofs: [{ case: "career-a", capture: "no-karma", action: "click:cmdImproveBOD", actionIndex: 1 }] },
  ]);
  const remove = interaction(result, "frmCareer.cmdDelete.Click");
  deepStrictEqual(remove.status === "deferred" ? null : remove.prompts, [{ id: "Message_DeleteContact", text: deleteContact, ambiguous: false, status: "unproved" }], "its capture shows no message box");
});

test("a message box after another acting action, or one that shows another text, proves no prompt", () => {
  const result = manifest([{
    case: "career-a",
    actions: [
      { action: "capture:before", outcome: "performed" },
      { action: "click:cmdImproveBOD", outcome: "performed" },
      { action: "click:cmdNote", outcome: "performed" },
      { action: "capture:shown", outcome: "performed" },
      { action: "answerMessageBox:OK", outcome: "performed" },
      { action: "capture:back", outcome: "performed" },
      { action: "click:cmdDelete", outcome: "performed" },
      { action: "capture:other", outcome: "performed" },
    ],
    captures: [
      { capture: "before", outcome: "performed", tree: careerTree() },
      { capture: "shown", outcome: "performed", tree: messageBoxTree(notEnoughKarma) },
      { capture: "back", outcome: "performed", tree: careerTree() },
      { capture: "other", outcome: "performed", tree: messageBoxTree("Something else entirely.") },
    ],
  }]);
  const body = interaction(result, "frmCareer.cmdImproveBOD.Click");
  equal(body.status, "exercised");
  ok(body.prompts.every((prompt) => prompt.status === "unproved"), "a click stands between the body click and the capture");
  const remove = interaction(result, "frmCareer.cmdDelete.Click");
  ok(remove.status !== "deferred" && remove.prompts.every((prompt) => prompt.status === "unproved"));
});

function targets(result: CoverageManifest, proved: ReadonlySet<string> = new Set()) {
  return computeTargets({ baselineThread: "wf-1", inventory, manifest: result, provedControls: new Set(), provedInteractions: proved });
}

test("cmdImproveBOD_Click proved through Message_NotEnoughKarma stays a target naming its confirmation prompt", () => {
  const document = targets(manifest([noKarma]));
  const karma = document.targets.find((target) => target.id === "frmCareer#cmdImproveBOD_Click");
  deepStrictEqual(karma, {
    id: "frmCareer#cmdImproveBOD_Click", kind: "handler", class: "frmCareer", mode: "career", pages: [],
    controls: [{ name: "cmdImproveBOD", type: "System.Windows.Forms.Button", text: null }], tabControl: null,
    interactions: [], prompts: [{ interaction: "frmCareer.cmdImproveBOD.Click", id: "Message_ConfirmKarmaExpense", text: confirmKarma }],
  });
  equal(document.outOfReach.total, 0, "an exercised binding is never out of reach");
});

test("a handler with one prompt is covered once its binding is exercised, proved prompt or not", () => {
  const document = targets(manifest([noKarma]));
  equal(document.targets.some((target) => target.id === "frmCareer#cmdDelete_Click"), false);
  const unexercised = targets(manifest([confirmation])).targets.find((target) => target.id === "frmCareer#cmdDelete_Click");
  deepStrictEqual([unexercised?.interactions, unexercised?.prompts], [["frmCareer.cmdDelete.Click"], []], "while unexercised it is a target of its binding only");
});

test("a binding whose every prompt was proved is covered, by the captures or by the registry", () => {
  const both = targets(manifest([noKarma, confirmation]));
  equal(both.targets.some((target) => target.id === "frmCareer#cmdImproveBOD_Click"), false);

  const proved = new Set([promptProofId("frmCareer.cmdImproveBOD.Click", "Message_ConfirmKarmaExpense")]);
  const registry = targets(manifest([noKarma]), proved);
  equal(registry.targets.some((target) => target.id === "frmCareer#cmdImproveBOD_Click"), false);
  equal(registry.coveredByRegistry.interactions, 1);
  const karma = targets(manifest([noKarma])).targets.find((target) => target.id === "frmCareer#cmdImproveBOD_Click")!;
  ok(isCovered(karma, { controls: new Set(), interactions: proved }));
  ok(!isCovered(karma, { controls: new Set(), interactions: new Set(["frmCareer.cmdImproveBOD.Click"]) }), "proving the binding again leaves its prompt");
});

/** A scenario run of clean sides, every capture compared and within the threshold. */
function scenarioRun(cases: readonly CaseSpec[]): string {
  const folder = writeRun(scratch(), "20261003T120000Z-0000bbbb", cases);
  const coverage = JSON.parse(readFileSync(join(folder, "coverage.json"), "utf8")) as ExecutionCoverage;
  for (const item of coverage.cases) {
    item.plannedActions = cases.find((spec) => spec.case === item.case)!.actions.length;
    item.sides = item.sides.map((side) => ({ ...side, contiguous: true, notRun: 0, failures: [] }));
  }
  coverage.invalidReasons = [];
  coverage.valid = true;
  writeFileSync(join(folder, "coverage.json"), JSON.stringify(coverage));
  const results: CaptureResults = {
    runId: "20261003T120000Z-0000bbbb", threshold: 0.00004,
    results: cases.flatMap((item) => item.captures.map((capture) => ({
      case: item.case, characterFile: "Shpala.chum", mode: "career" as const, capture: capture.capture, passed: true, reason: "within-threshold" as const, difference: 0,
    }))),
  };
  writeFileSync(join(folder, "results.json"), JSON.stringify(results));
  return folder;
}

test("a scenario that proves the remaining prompt of an exercised binding proves it by its prompt proof ID, and yields it", () => {
  const baseline = manifest([noKarma]);
  const scenario = { ...confirmation, case: "career-a@confirm" };
  const { proofs } = proveScenarios({
    runFolder: scenarioRun([scenario]), inventory, scope, baseline, provedControls: new Set(), provedInteractions: new Set(),
    scenarios: plan([scenario]),
  });
  deepStrictEqual(proofs[0]!.proofs.interactions, [promptProofId("frmCareer.cmdImproveBOD.Click", "Message_ConfirmKarmaExpense")]);
  ok(isProven(proofs[0]!));
  equal(scenarioYield(proofs[0]!), 1);

  const again = proveScenarios({
    runFolder: scenarioRun([scenario]), inventory, scope, baseline, provedControls: new Set(),
    provedInteractions: new Set([promptProofId("frmCareer.cmdImproveBOD.Click", "Message_ConfirmKarmaExpense")]), scenarios: plan([scenario]),
  });
  deepStrictEqual(again.proofs[0]!.proofs.interactions, [], "what the registry proved is no new proof");

  const coverage = { controls: { active: 3, observed: 1 }, interactions: { active: 3, exercised: 1 } };
  deepStrictEqual(coverageAfter(coverage, proofs), coverage, "a proved prompt leaves the exercised bindings as they were");
});

test("a prompt without a text asks for nothing: a binding with one prompt that has a text is covered once it is exercised", () => {
  const computed = { id: "strMessage", text: null, keys: [], ambiguous: false };
  const partly: SourceInventory = {
    ...inventory,
    classes: inventory.classes.map((item) => ({
      ...item,
      interactions: item.interactions.map((entry) => entry.id !== "frmCareer.cmdImproveBOD.Click" ? entry
        : { ...entry, prompts: [computed, entry.prompts.find((prompt) => prompt.id === "Message_NotEnoughKarma")!] }),
    })),
  };
  deepStrictEqual(countedPrompts(partly.classes[0]!.interactions.find((entry) => entry.id === "frmCareer.cmdImproveBOD.Click")!.prompts), []);
  const run = writeRun(scratch(), "run-1", [noKarma]);
  const result = CoverageManifestSchema.parse(buildCoverageManifest({ inventory: partly, scope, scopePath: scope.path, plan: plan([noKarma]), runs: [readRunObservation(run)] }));
  const document = computeTargets({ baselineThread: "wf-1", inventory: partly, manifest: result, provedControls: new Set(), provedInteractions: new Set() });
  equal(document.targets.some((target) => target.id === "frmCareer#cmdImproveBOD_Click"), false);
});

test("the app's own source: cmdImproveBOD_Click asks for the karma warning and its confirmation only, and the cyberzombie requirements match their added lines", () => {
  const app = buildSourceInventory(repositoryRoot, compiledSourcePaths(repositoryRoot, processGit(repositoryRoot)));
  const of = (id: string) => app.classes.find((item) => item.name === "frmCareer")!.interactions.find((item) => item.id === id)!.prompts;
  deepStrictEqual(countedPrompts(of("frmCareer.cmdImproveBOD.Click")), [
    { id: "Message_ConfirmKarmaExpense", text: confirmKarma, keys: ["Message_ConfirmKarmaExpense"], ambiguous: false },
    { id: "Message_NotEnoughKarma", text: notEnoughKarma, keys: ["Message_NotEnoughKarma"], ambiguous: false },
  ]);
  const cyberzombie = countedPrompts(of("frmCareer.mnuSpecialCyberzombie.Click"));
  deepStrictEqual(cyberzombie.map((prompt) => prompt.id), ["Message_CyberzombieConfirm", "Message_CyberzombieRequirements + …"]);
  deepStrictEqual(cyberzombie[1]!.keys, ["Message_CyberzombieRequirements", "Message_CyberzombieRequirementsEssence", "Message_CyberzombieRequirementsStimulator"]);
  const strings = new Map(readLanguageStrings(repositoryRoot).map((entry) => [entry.key, entry.text]));
  const box = cyberzombie[1]!.keys.map((key) => strings.get(key)!).join("\n\t");
  ok(promptMatches(cyberzombie[1]!.text, box), box);
  // Its confirmations are filled with .Replace where they are passed on.
  deepStrictEqual(countedPrompts(of("frmCareer.chkJoinGroup.CheckedChanged")).map((prompt) => prompt.id), [
    "Message_ConfirmKarmaExpenseJoinGroup", "Message_ConfirmKarmaExpenseJoinNetwork", "Message_ConfirmKarmaExpenseLeaveGroup",
    "Message_ConfirmKarmaExpenseLeaveNetwork", "Message_NotEnoughKarma",
  ]);
});
