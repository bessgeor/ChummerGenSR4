// Says what the trial of a new ability covers, by the program of the source tree it lies in.
//   node --import tsx workflow/src/self/trial-coverage.ts <app source> <run folder> <case> <output>
// Writes `{ "covered": [...] }`: the items of the coverage's screen measures that the run shows, by the names
// `coverage.json` gives them. The captures count as matching: whether both apps look the same is judged elsewhere.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { screenCoverage } from "../coverage/screen-coverage.js";
import { compiledSourcePaths, processGit } from "../diagnosis/source-snapshot.js";
import { buildCoverageManifest } from "../inventory/coverage-manifest.js";
import { defaultScopeFile } from "../inventory/inventory-service.js";
import { readRunObservation } from "../inventory/run-observations.js";
import { readScope } from "../inventory/scope.js";
import { buildSourceInventory } from "../inventory/source-inventory.js";

const [source, runFolder, caseName, output] = process.argv.slice(2) as [string, string, string, string];

const inventory = buildSourceInventory(source, compiledSourcePaths(source, processGit(source)));
const run = readRunObservation(runFolder);
const shown = run.cases.find((item) => item.case === caseName);
if (shown === undefined) throw new Error(`The run has no case ${caseName}.`);
const manifest = buildCoverageManifest({
  inventory,
  scope: readScope(join(source, defaultScopeFile)),
  scopePath: defaultScopeFile.replaceAll("\\", "/"),
  plan: [
    {
      name: caseName,
      mode: caseName.startsWith("career-") ? "career" : "build",
      captures: shown.captures.map((item) => item.capture),
    },
  ],
  runs: [run],
});
const captures = shown.captures.flatMap(({ capture, actionIndex }) =>
  actionIndex === null ? [] : [{ capture, actionIndex, matches: true }],
);
const { controls, actions, messages, tooltips } = screenCoverage({
  inventory,
  manifest,
  compared: new Map([[caseName, captures]]),
  goal: { exceptions: [] },
});
const covered = [controls, actions, messages, tooltips].flatMap((item) => [
  ...item.coveredBy.keys(),
]);
writeFileSync(output, `${JSON.stringify({ covered }, null, 2)}\n`);
