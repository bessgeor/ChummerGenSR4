// Holds a pull request to the code of the app's library that the app's C# tests reached before it.
//   node ci/app-reach.mjs <folder of coverlet's reports before> <folder of those after>
// Exit status: 0 every method that was reached and is still there is reached; 1 not so; 2 wrong usage or no report.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Adds one of coverlet's JSON reports to `into`: method -> whether a test reached it. */
export function addReport(report, into = new Map()) {
  for (const documents of Object.values(report)) {
    for (const classes of Object.values(documents)) {
      for (const methods of Object.values(classes)) {
        for (const [name, { Lines: lines }] of Object.entries(methods)) {
          into.set(name, into.get(name) === true || Object.values(lines ?? {}).some((hits) => hits > 0));
        }
      }
    }
  }
  return into;
}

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
  return [...before].filter(([, isReached]) => isReached).flatMap(([method]) => {
    const now = after.has(method) ? method : only(moved.get(own(method))) ?? only(changed.get(named(method)));
    return now === undefined || after.get(now) ? [] : [now === method ? method : `${now}, before ${method}`];
  });
}

const reached = (methods) => `${[...methods.values()].filter(Boolean).length} of ${methods.size}`;

function readReports(folder) {
  const files = existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".json")) : [];
  const methods = new Map();
  for (const file of files) addReport(JSON.parse(readFileSync(join(folder, file), "utf8")), methods);
  return methods;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [before, after] = process.argv.slice(2, 4).map(readReports);
  if (before === undefined || after === undefined || before.size === 0 || after.size === 0) {
    console.error("usage: node ci/app-reach.mjs <reports before> <reports after>; each folder needs a report with methods");
    process.exit(2);
  }
  console.log(`The app's tests reach ${reached(after)} methods of its library; before, ${reached(before)}.`);
  const missing = lost(before, after);
  if (missing.length > 0) {
    console.error(`${missing.length} that they reached before are reached by no test now. Keep or add a test for each:`);
    for (const method of missing) console.error(`  ${method}`);
    process.exit(1);
  }
}
