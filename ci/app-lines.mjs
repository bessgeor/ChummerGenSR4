// Fails when a file of the harness holds a line of the app's code, or a project of it links the app. The app is under the GPL and the harness is not, so
// none of its code may be copied in, a sample in a test included: write a made-up one instead.
//   node ci/app-lines.mjs [<the project's checkout>]     the harness's own checkout when it is left out
//
// A line of the app counts when it is long enough and names enough things to be somebody's own; `using System;` or
// `return true;` is anybody's. It is found inside a longer line too, as in a quoted string.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readOwnership, sidesOf } from "./ownership.mjs";

const shortest = 20;
const fewestNames = 3;

/** Words of the language, which name nothing. */
const keywords = new Set(("abstract as async await base bool break byte case catch char class const continue decimal default delegate do double else enum event "
  + "explicit extern false finally fixed float for foreach get goto if implicit in int interface internal is lock long namespace new null object operator out "
  + "override params partial private protected public readonly ref return sbyte sealed set short sizeof static string struct switch this throw true try typeof uint "
  + "ulong unchecked unsafe ushort using value var virtual void volatile when where while yield").split(" "));

const spaced = (line) => line.replace(/\s+/g, " ").trim();

/** Whether a line says enough to be somebody's own. A name of one letter does not count. */
export function isOwn(line) {
  if (line.length < shortest || /^using [\w.]+;$/.test(line)) return false;
  return new Set((line.match(/[A-Za-z_]\w+/g) ?? []).filter((word) => !keywords.has(word))).size >= fewestNames;
}

/** Where the app's lines stand: the first letters of a line -> the lines that start so -> the first place of each. */
export function indexLines(files) {
  const index = new Map();
  for (const [file, text] of files) {
    text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, number) => {
      const line = spaced(raw);
      if (!isOwn(line)) return;
      const start = line.slice(0, shortest);
      const lines = index.get(start) ?? new Map();
      index.set(start, lines);
      if (!lines.has(line)) lines.set(line, `${file}:${number + 1}`);
    });
  }
  return index;
}

/** The app's lines a text holds, each with its line number there and its place in the app; of two that overlap, the first and longest. */
export function appLinesIn(text, index) {
  return text.split(/\r?\n/).flatMap((raw, number) => {
    // In a string a line break, a tab and a quotation mark are escaped.
    const line = spaced(raw.replace(/\\[rnt]/g, " ").replace(/\\(["'`\\])/g, "$1"));
    const found = [];
    for (let at = 0; at + shortest <= line.length; at += 1) {
      if (at > 0 && /\w/.test(line[at - 1]) && /\w/.test(line[at])) continue;
      const lines = index.get(line.slice(at, at + shortest));
      const longest = [...(lines?.keys() ?? [])].filter((own) => line.startsWith(own, at)).sort((left, right) => right.length - left.length)[0];
      if (longest === undefined) continue;
      found.push({ number: number + 1, line: longest, place: lines.get(longest) });
      at += longest.length - 1;
    }
    return found;
  });
}

/** The files and folders a project names in the app's folders, each with its line number. */
export function linksIn(file, text, folders) {
  return text.split(/\r?\n/).flatMap((line, number) => [...line.matchAll(/\b(?:Include|Project|Path|HintPath)="([^"]+)"/g)]
    .map(([link, path]) => ({ number: number + 1, line: link, place: posix.normalize(posix.join(posix.dirname(file), path.replaceAll("\\", "/"))) }))
    .filter(({ place }) => folders.some((folder) => place === folder || place.startsWith(`${folder}/`))));
}

/** Whether an exception covers a line: one for a file, one for a folder (its path ends with a slash), or one for a single line of a file. */
export const isExcepted = (exceptions, file, line) =>
  exceptions.some(({ path, line: only }) => (path.endsWith("/") ? file.startsWith(path) : file === path) && (only === undefined || only === line));

/** The lines of a project's app in the harness of a checkout. */
export function check(root, project = root) {
  const trackedIn = (checkout, ...folders) => execFileSync("git", ["ls-files", "-z", "--", ...folders], { cwd: checkout, encoding: "utf8", maxBuffer: 1 << 27 }).split("\0").filter((file) => file !== "");
  const tracked = (...folders) => trackedIn(root, ...folders);
  const read = (file) => readFileSync(join(root, file), "utf8");
  const readApp = (file) => readFileSync(join(project, file), "utf8");
  const { compiledFolders } = JSON.parse(readApp("workflow/adapter.json"));
  const exceptions = JSON.parse(read("ci/app-lines-exceptions.json"));
  const index = indexLines(trackedIn(project, ...compiledFolders).filter((file) => file.endsWith(".cs")).map((file) => [file, readApp(file)]));
  if (index.size === 0) throw new Error(`No code of the app in ${compiledFolders.join(", ")}: nothing could be compared`);
  const links = tracked("parity/").filter((file) => /\.(?:csproj|props|targets|slnx)$/.test(file)).flatMap((file) => linksIn(file, read(file), [...compiledFolders, "tests"]).map((hit) => ({ file, ...hit })));
  const ownership = readOwnership(root);
  const isHarness = (file) => sidesOf(file, ownership).includes("harness");
  const lines = tracked().filter(isHarness).flatMap((file) => appLinesIn(read(file), index).filter(({ line }) => !isExcepted(exceptions, file, line)).map((hit) => ({ file, ...hit })));
  return [...links, ...lines];
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const harness = resolve(import.meta.dirname, "..");
  const hits = check(harness, resolve(process.argv[2] ?? harness));
  for (const { file, number, line, place } of hits) console.error(`${file}:${number}: ${line}\n  the app's: ${place}`);
  if (hits.length > 0) {
    console.error(`::error::${hits.length} lines of the app's code, or links to it, in the harness. The app is under the GPL and the harness is not: write made-up lines instead, and put tests of the app in tests/. Only a person adds an exception.`);
    process.exit(1);
  }
  console.log("No line of the app's code in the harness");
}
