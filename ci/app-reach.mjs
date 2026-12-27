// Holds a pull request to the share of the app's library that the app's C# tests ran before it.
//   node ci/app-reach.mjs <folder of coverlet's reports before> <folder of those after>
// Exit status: 0 the share of code lines is no smaller; 1 it is; 2 wrong usage or no report.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Adds one of coverlet's JSON reports to `into`: method -> its lines -> whether a test ran them. */
export function addReport(report, into = new Map()) {
  for (const documents of Object.values(report)) {
    for (const classes of Object.values(documents)) {
      for (const methods of Object.values(classes)) {
        for (const [name, { Lines: lines }] of Object.entries(methods)) {
          const known = into.get(name) ?? new Map();
          for (const [line, hits] of Object.entries(lines ?? {})) known.set(line, known.get(line) === true || hits > 0);
          into.set(name, known);
        }
      }
    }
  }
  return into;
}

const isReached = (lines) => [...lines.values()].includes(true);

/** How many code lines there are and how many a test ran. */
export function countLines(methods) {
  const lines = [...methods.values()].flatMap((method) => [...method.values()]);
  return { run: lines.filter(Boolean).length, all: lines.length };
}

/** Whether the share after is smaller, without rounding. */
export const isLess = (after, before) => after.run * before.all < before.run * after.all;

/** `Load(System.String)` of `System.Void Chummer.Gear::Load(System.String)`. */
const own = (method) => method.slice(method.lastIndexOf("::") + 2);
/** `Chummer.Gear::Load` of the same. */
const named = (method) => method.slice(0, method.indexOf("(")).split(" ").at(-1);

/**
 * The methods that tests reached before and no longer reach. One that is gone counts by the only new method of the same
 * name and parameters, or else of the same class and name, so code that moves to another class or takes other parameters
 * keeps its tests. One that is gone for good is not missed.
 */
export function lost(before, after) {
  const added = [...after.keys()].filter((method) => !before.has(method));
  const [moved, changed] = [Map.groupBy(added, own), Map.groupBy(added, named)];
  const only = (methods) => (methods?.length === 1 ? methods[0] : undefined);
  return [...before].filter(([, lines]) => isReached(lines)).flatMap(([method]) => {
    const now = after.has(method) ? method : only(moved.get(own(method))) ?? only(changed.get(named(method)));
    return now === undefined || isReached(after.get(now)) ? [] : [now === method ? method : `${now}, before ${method}`];
  });
}

const describe = ({ run, all }) => `${((100 * run) / all).toFixed(3)} % (${run} of ${all} code lines)`;

function readReports(folder) {
  const files = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".json")) : [];
  const methods = new Map();
  for (const file of files) addReport(JSON.parse(readFileSync(join(folder, file), "utf8")), methods);
  return methods;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [before, after] = process.argv.slice(2, 4).map(readReports);
  const [linesBefore, linesAfter] = [before, after].map((methods) => countLines(methods ?? new Map()));
  if (linesBefore.all === 0 || linesAfter.all === 0) {
    console.error("usage: node ci/app-reach.mjs <reports before> <reports after>; each folder needs a report with code lines");
    process.exit(2);
  }
  console.log(`The app's tests run ${describe(linesAfter)} of its library; before, ${describe(linesBefore)}.`);
  const missing = lost(before, after);
  if (missing.length > 0) {
    console.log(`No test runs these methods any more (${missing.length}):`);
    for (const method of missing) console.log(`  ${method}`);
  }
  if (isLess(linesAfter, linesBefore)) {
    console.error("That is a smaller share than before. Add tests that run more of the library.");
    process.exit(1);
  }
}
