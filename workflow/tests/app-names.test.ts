import { deepStrictEqual, ok } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { adapter } from "../src/adapter.js";

const source = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
/** The one file that is this app's own code: it reads what a character file says. */
const ownFile = "discovery/character-facts.ts";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What names the app: the adapter's names for it and its parts, and words of its game. */
const names: readonly RegExp[] = [
  ...[adapter.app.shortName, adapter.app.name, adapter.name, adapter.localDataFolder].map(
    (name) => new RegExp(escaped(name), "i"),
  ),
  // A folder's name can be a word of its own, so it counts only as a path or a whole text.
  ...adapter.compiledFolders.map(
    (folder) => new RegExp(`\\b${escaped(folder)}[/\\\\]|["'\`]${escaped(folder)}["'\`]`),
  ),
  ...[...adapter.inputFolders, adapter.libraryProject].map((path) => new RegExp(escaped(path))),
  ...[...Object.values(adapter.forms), ...adapter.outsideWindows].map(
    (type) => new RegExp(`\\b${escaped(type)}\\b`),
  ),
  // The app's forms are all called so, also those the adapter does not name.
  /\bfrm[A-Z]\w*/,
  new RegExp(`\\b${escaped(adapter.languageCall.receiver.split(".")[0]!)}\\b`),
  new RegExp(`\\b${escaped(adapter.languageCall.method)}\\b`),
  /shadowrun|karma|nuyen|metatype|technomancer|metamagic|resonance|initiation/i,
];

/** The lines of a source text that name the app. */
function named(text: string): { readonly line: number; readonly text: string }[] {
  return text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      names.some((name) => name.test(line)) ? [{ line: index + 1, text: line.trim() }] : [],
    );
}

function sourceFiles(): string[] {
  return readdirSync(source, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(source, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
}

test("no file of the workflow but the reader of its files names the app", () => {
  const files = sourceFiles();
  ok(files.includes("adapter.ts") && files.includes(ownFile));
  const found = files
    .filter((file) => file !== ownFile)
    .flatMap((file) =>
      named(readFileSync(join(source, file), "utf8")).map(
        ({ line, text }) => `workflow/src/${file}:${line}: ${text}`,
      ),
    );
  deepStrictEqual(
    found,
    [],
    "Take the name from workflow/adapter.json.",
  );
});

test("a line that names the app is found, and a general one is not", () => {
  const naming = [
    'const executable = "ChummerGenSR4.exe";',
    "// Only Chummer does this.",
    'if (path.startsWith("Core/")) return;',
    'join(root, "Core")',
    'const languages = "bin/lang/de.xml";',
    'form === "frmCareer"',
    'form === "frmSelectGear"',
    "LanguageManager.Instance",
    'call.name === "GetString"',
    "const karma = 400;",
  ];
  deepStrictEqual(
    naming.filter((line) => named(line).length === 0),
    [],
  );
  const general = [
    "for (const folder of compiledFolders) copy(folder);",
    "// The core of the difference lies at nearly the same place.",
    "const form = formOfMode[item.mode];",
  ];
  deepStrictEqual(general.flatMap(named), []);
});
