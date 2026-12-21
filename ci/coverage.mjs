// Adds up the stored coverage of the workflow tests and prints it as Markdown.
//   node ci/coverage.mjs <folder> [--changed <file listing changed paths>]
// A stored result counts only while its key fits the files its test reaches now, so a test that did not run may count
// with its last result, and the result of changed code never does. Results that no longer fit are deleted.
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inputKey, readCheckout, testFiles } from "./plan.mjs";

/** Adds an lcov text to `into`: file -> line -> hits. */
export function addLcov(text, into) {
  let lines;
  for (const row of text.split(/\r?\n/)) {
    if (row.startsWith("SF:")) {
      const file = row.slice(3);
      lines = into.get(file) ?? new Map();
      into.set(file, lines);
    } else if (row.startsWith("DA:")) {
      const [line, hits] = row.slice(3).split(",").map(Number);
      lines.set(line, (lines.get(line) ?? 0) + hits);
    }
  }
  return into;
}

export function share(files) {
  const hits = [...files].flatMap((lines) => [...lines.values()]);
  const covered = hits.filter((count) => count > 0).length;
  return hits.length === 0 ? "none" : `${((100 * covered) / hits.length).toFixed(1)} % (${covered} of ${hits.length} lines)`;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  const changedIndex = process.argv.indexOf("--changed");
  const checkout = readCheckout(resolve(import.meta.dirname, ".."));
  const covered = new Map();
  const counted = new Set();
  for (const name of existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".lcov")) : []) {
    const text = readFileSync(join(folder, name), "utf8");
    const [test, key] = text.slice("TN:".length, text.indexOf("\n")).split(" ");
    if (checkout.files.has(test) && inputKey(test, checkout) === key) {
      counted.add(test);
      addLcov(text, covered);
    } else rmSync(join(folder, name));
  }
  const tests = testFiles(checkout.files);
  const missing = tests.filter((test) => !counted.has(test));
  const report = [
    "## Workflow test coverage", "",
    `${share(covered.values())}, from ${counted.size} of ${tests.length} test files. Source files that no test loads are not counted.`,
  ];
  if (missing.length > 0) report.push("", `No stored result fits the current files for ${missing.length}:`, "", ...missing.map((test) => `- \`${test}\``));
  const changed = changedIndex < 0 ? [] : readFileSync(process.argv[changedIndex + 1], "utf8").split(/\r?\n/).filter((file) => covered.has(file));
  if (changed.length > 0) report.push("", "| Changed file | Covered |", "| --- | --- |", ...changed.map((file) => `| \`${file}\` | ${share([covered.get(file)])} |`));
  console.log(report.join("\n"));
}
