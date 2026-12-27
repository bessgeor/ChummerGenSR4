// Which side a tracked file belongs to: the harness, or the project it works on (ci/ownership.json).
//
// An entry is a file, or a folder when it ends with a slash. The longest entry that covers a path decides, so an
// entry may take a folder out of a larger one of the other side.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const sides = ["harness", "project"];

const covers = (entry, path) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry);

/** The sides of the longest entries that cover a path: one, unless the list has a mistake. */
export function sidesOf(path, list) {
  const found = sides.flatMap((side) =>
    list[side].filter((entry) => covers(entry, path)).map((entry) => ({ side, length: entry.length })));
  const longest = Math.max(...found.map(({ length }) => length));
  return found.filter(({ length }) => length === longest).map(({ side }) => side);
}

/** What is wrong between the list and the tracked files; empty when every file is on one side. */
export function problems(files, list) {
  const unclear = files.flatMap((file) => {
    const found = sidesOf(file, list);
    if (found.length === 1) return [];
    return [found.length === 0 ? `${file} is on neither side` : `${file} is there twice: ${found.join(", ")}`];
  });
  const entries = sides.flatMap((side) => list[side].map((entry) => ({ side, entry })));
  const idle = entries.flatMap(({ side, entry }) => {
    if (!files.some((file) => covers(entry, file))) return [`${entry} covers no tracked file`];
    const rest = { ...list, [side]: list[side].filter((other) => other !== entry) };
    return sidesOf(entry, rest).join() === side ? [`${entry} says what a larger folder says already`] : [];
  });
  return [...unclear, ...idle];
}

export const readOwnership = (root = resolve(import.meta.dirname, "..")) =>
  JSON.parse(readFileSync(join(root, "ci", "ownership.json"), "utf8"));

/** The tracked files with the folder each lies in and the ID of its content: of two checkouts, each one's own side. */
export function trackedFiles(harness, project = harness) {
  const list = harness === project ? null : readOwnership(harness);
  const read = (root, side) => execFileSync("git", ["ls-files", "-s", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 27 }).split("\0")
    .filter((line) => line !== "").map((line) => line.split("\t")).filter(([, file]) => list === null || sidesOf(file, list).includes(side))
    .map(([entry, file]) => [file, { root, blob: entry.split(" ")[1] }]);
  return new Map(list === null ? read(harness) : [...read(harness, "harness"), ...read(project, "project")]);
}
