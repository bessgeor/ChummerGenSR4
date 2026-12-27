import { deepStrictEqual, ok } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { adapter } from "../src/adapter.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The folders whose code names no app: the workflow and the tools that run and compare any two. */
const scanned = ["workflow/src", "parity/src"];
/** The one file that is this app's own code: it reads what a character file says. */
const ownFile = "workflow/src/discovery/character-facts.ts";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What names the app: the adapter's names for it and its parts, and words of its game. */
const names: readonly RegExp[] = [
  ...[
    adapter.app.shortName,
    adapter.app.name,
    adapter.name,
    adapter.localDataFolder,
    adapter.originalSha256,
    adapter.registryOptions.key,
  ].map((name) => new RegExp(escaped(name), "i")),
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
  /shadowrun|karma|nuyen|metatype|technomancer|metamagic|resonance|initiation/i,
];

/** The app's own call by its method alone. C# has methods of that name, so there its class tells. */
const languageMethod = new RegExp(`\\b${escaped(adapter.languageCall.method)}\\b`);

/** The lines of a source text that name the app. */
function named(text: string, isCSharp = false): { readonly line: number; readonly text: string }[] {
  return text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      (isCSharp ? names : [...names, languageMethod]).some((name) => name.test(line)) ? [{ line: index + 1, text: line.trim() }] : [],
    );
}

/** The files below a folder of the repository, without what a build of the tools leaves there. */
function filesBelow(folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (!entry.isDirectory()) return [path];
    return folder.startsWith("parity/") && ["bin", "obj"].includes(entry.name) ? [] : filesBelow(path);
  });
}

test("no file of the workflow and the capture tools but the reader of its files names the app", () => {
  const files = scanned.flatMap(filesBelow);
  for (const known of ["workflow/src/adapter.ts", ownFile, "parity/src/Parity.Capture/Program.cs"]) {
    ok(files.includes(known), known);
  }
  const found = files
    .filter((file) => file !== ownFile)
    .flatMap((file) =>
      named(readFileSync(join(root, file), "utf8"), file.endsWith(".cs")).map(
        ({ line, text }) => `${file}:${line}: ${text}`,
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
    "internal sealed class ChummerUiDriver",
    `private const string Pinned = "${adapter.originalSha256}";`,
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
  deepStrictEqual(general.flatMap((line) => named(line)), []);
  deepStrictEqual(named("string text = Encoding.UTF8.GetString(bytes);", true), []);
});
