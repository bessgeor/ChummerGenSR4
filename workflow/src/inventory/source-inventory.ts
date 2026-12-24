import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SetupError } from "../host/setup-error.js";
import { sha256Lines, sha256Text } from "../steps/fingerprint.js";
import { CodeIndex, ownReceivers, partId, type LanguagePart, type ReachedPrompt } from "./call-graph.js";
import { parseCodeFile, type CodeFile } from "./code-parser.js";
import { parseDesigner, type DesignerClass } from "./designer-parser.js";
import { languageFile, readLanguageStrings } from "./language-strings.js";
import type { InventoryClass, InventoryPrompt, SourceInventory } from "./source-inventory-document.js";
import { tooltipsIn } from "./tooltips.js";

const designerSuffix = ".Designer.cs";

function ordinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * The context menus a class's code file assigns to tree nodes: `<expression>.ContextMenuStrip = <menu>` with a menu the
 * class declares, unless the expression is the instance itself or one of the class's own controls, whose menu the
 * assignment is.
 */
function nodeMenusOf(item: DesignerClass, index: CodeIndex): string[] {
  const declared = new Set(item.controls.map((control) => control.name));
  const menus = new Set<string>();
  for (const facts of index.factsIn(item.name, item.codeFile)) {
    for (const assignment of facts.menuAssignments) {
      if (!declared.has(assignment.menu)) continue;
      if (assignment.bare && (ownReceivers.has(assignment.root) || declared.has(assignment.root))) continue;
      menus.add(assignment.menu);
    }
  }
  return [...menus].sort(ordinal);
}

/** The user-control classes a class hosts: its designer fields of such a type and those its code (in any of its files) creates. */
function hostsOf(item: DesignerClass, index: CodeIndex, userControls: ReadonlySet<string>): string[] {
  const hosted = new Set<string>();
  for (const control of item.controls) {
    const type = control.type.replace(/<.*$/, "").slice(control.type.replace(/<.*$/, "").lastIndexOf(".") + 1);
    if (userControls.has(type)) hosted.add(type);
  }
  for (const created of index.createdBy(item.name)) if (userControls.has(created)) hosted.add(created);
  hosted.delete(item.name);
  return [...hosted].sort(ordinal);
}

/** The English text of a language string by its key, or undefined when the language file does not hold it. */
type EnglishText = (key: string) => string | undefined;

/** A placeholder of a language string, or a part of a text the code fills in. */
const filled = /\{(?:\d+|…)\}/g;

/**
 * A message box text's ID, English text and keys. A language string reads as the app shows it, with its `\n` as line
 * breaks; a key the English language file does not hold fails the inventory, also one the code only adds to a text. A text
 * whose language strings and literals hold no letter or digit has none, as it would match nearly any message box.
 */
function promptOf({ parts, ambiguous }: ReachedPrompt, english: EnglishText): InventoryPrompt {
  const held = (part: LanguagePart): string => {
    const found = english(part.key);
    if (found === undefined) {
      throw new SetupError(`${part.file}:${part.line}: ${part.method} shows the language string ${part.key} in a message box, and ${languageFile} does not hold it.`);
    }
    return found.replace(/\\n/g, "\n");
  };
  const keys: string[] = [];
  const read = (part: LanguagePart): string => {
    keys.push(part.key);
    return held(part);
  };
  const text = parts.map((part) => {
    switch (part.kind) {
      case "literal": return part.text;
      case "computed": return "{…}";
      case "language": return read(part);
      case "appended":
        part.strings.forEach(read);
        return "{…}";
    }
  }).join("");
  const worded = /[\p{L}\p{N}]/u.test(text.replace(filled, ""));
  return { id: parts.map(partId).join(" + "), text: worded ? text : null, keys, ambiguous };
}

/**
 * A designer class completed from the code: each control's WinForms type and node menus, each binding's reach, the user
 * controls it hosts, its tooltips.
 */
function complete(
  item: DesignerClass, index: CodeIndex, formClasses: ReadonlySet<string>, userControls: ReadonlySet<string>, english: EnglishText, read: (path: string) => string | null,
): InventoryClass {
  const formsTypes = new Map(item.controls.map((control) => [control.name, index.formsType(control.type)]));
  const nodeMenus = nodeMenusOf(item, index);
  const declared = new Set(formsTypes.keys());
  const tooltips = [item.designerFile, item.codeFile].flatMap((path) => tooltipsIn(path, read(path) ?? "", declared));
  return {
    ...item,
    controls: item.controls.map((control) => ({ ...control, formsType: formsTypes.get(control.name)!, nodeMenus: formsTypes.get(control.name) === "TreeView" ? nodeMenus : [] })),
    interactions: item.interactions.map((interaction) => {
      const reach = index.reach(item.name, interaction.handler, formClasses);
      return { ...interaction, opens: [...reach.opens], prompts: reach.prompts.map((prompt) => promptOf(prompt, english)), effects: [...reach.effects], closes: reach.closes };
    }),
    hosts: hostsOf(item, index, userControls),
    tooltips: [...new Set(tooltips)].sort(ordinal),
  };
}

/**
 * Parses every C# file among the compiled source's paths (relative to `root`, with / separators): the designer files,
 * each with its code file beside it, give the classes with `InitializeComponent`, and every file's methods give the calls
 * each binding's handler reaches. The English language file under `root` gives the texts of the message boxes those calls
 * show; it is read only when one shows a language string. Two classes with one name fail it.
 */
export function buildSourceInventory(root: string, sourcePaths: readonly string[]): SourceInventory {
  const texts = new Map<string, string | null>();
  const read = (path: string): string | null => {
    if (texts.has(path)) return texts.get(path)!;
    const full = join(root, path);
    const text = existsSync(full) ? readFileSync(full, "utf8") : null;
    texts.set(path, text);
    return text;
  };
  const paths = [...new Set(sourcePaths)].filter((path) => path.endsWith(".cs")).sort(ordinal);
  const designers: DesignerClass[] = [];
  for (const designerPath of paths.filter((path) => path.endsWith(designerSuffix))) {
    const designerText = read(designerPath);
    if (designerText === null) throw new SetupError(`The designer file ${designerPath} does not exist.`);
    const codePath = `${designerPath.slice(0, -designerSuffix.length)}.cs`;
    const parsed = parseDesigner({ designerPath, designerText, codePath, codeText: read(codePath) });
    if (parsed === null) continue;
    const other = designers.find((item) => item.name === parsed.name);
    if (other !== undefined) throw new SetupError(`The class ${parsed.name} is declared by ${other.designerFile} and ${designerPath}.`);
    designers.push(parsed);
  }
  const files: CodeFile[] = [];
  for (const path of [...new Set([...paths, ...designers.map((item) => item.codeFile)])].sort(ordinal)) {
    const text = read(path);
    if (text === null) throw new SetupError(`The source file ${path} does not exist.`);
    files.push(parseCodeFile(path, text));
  }
  const index = new CodeIndex(files);
  const formClasses = new Set(designers.filter((item) => index.formsType(item.name) === "Form").map((item) => item.name));
  const userControls = new Set(designers.filter((item) => index.formsType(item.name) === "UserControl").map((item) => item.name));
  let strings: ReadonlyMap<string, string> | null = null;
  let languageSha256: string | null = null;
  const english: EnglishText = (key) => {
    if (strings === null) {
      strings = new Map(readLanguageStrings(root).map((entry) => [entry.key, entry.text]));
      languageSha256 = sha256Text(readFileSync(join(root, languageFile), "utf8"));
    }
    return strings.get(key);
  };
  const classes = designers.map((item) => complete(item, index, formClasses, userControls, english, read)).sort((left, right) => ordinal(left.name, right.name));
  const hashed = [...texts].filter(([, text]) => text !== null).map(([path, text]) => `${path}\t${sha256Text(text!)}`);
  return {
    schemaVersion: 5,
    sourceSha256: sha256Lines(hashed.sort(ordinal)),
    languageSha256,
    classes,
    totals: {
      classes: classes.length,
      controls: classes.reduce((sum, item) => sum + item.controls.length, 0),
      interactions: classes.reduce((sum, item) => sum + item.interactions.length, 0),
    },
  };
}
