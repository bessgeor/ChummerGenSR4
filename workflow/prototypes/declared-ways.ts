// Trial: does a stored case, run on CI's machine with the released app alone, show what it is declared for?
import { cpSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { planCases, fixtureCaseFile } from "../src/cases/case-plan.js";
import { writeSuite } from "../src/cases/suite.js";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import { registryPaths, readRegistry } from "../src/discovery/registry.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import { defaultScopeFile } from "../src/inventory/inventory-service.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import { readScope } from "../src/inventory/scope.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";

const root = process.cwd();
const suiteFile = join(root, "parity", "cases", "trial-suite.json");
writeSuite(fixtureCaseFile(root), registryPaths(root), suiteFile);
const entries = readRegistry(registryPaths(root))!.entries;
const kinds = ["click", "setValue", "selectItem", "contextMenu", "answerMessageBox", "saveReload"];
const chosen = new Map(kinds.flatMap((kind) =>
  entries.filter((entry) => entry.actions.some((action) => action.type === kind)
    && entry.proofs.controls.length + entry.proofs.interactions.length > 0)
    .filter((_, index, all) => index === 0 || index === Math.floor(all.length / 2))
    .map((entry) => [entry.case, entry] as const)));
const names = [...chosen.keys()];
const technotest = /technotest|rigger_career|cmddeletecyberware/;
for (const name of names) if (!technotest.test(name)) chosen.delete(name);
names.splice(0, names.length, ...chosen.keys());
console.log(`${names.length} cases`, names);
const app = join(root, "out", "released");
cpSync(join(root, "bin"), app, { recursive: true });
const file = join(root, "out", "run-folder.txt");
const started = Date.now();
const run = spawnSync(process.execPath, ["--import", "tsx", "workflow/src/steps/capture-main.ts",
  "--case-file", suiteFile, ...names.flatMap((name) => ["--case", name]), "--ui-tree",
  "--candidate-exe", join(app, "ChummerGenSR4.exe"), "--run-folder-file", file], { stdio: "inherit" });
console.log(`capture exit ${run.status} in ${Math.round((Date.now() - started) / 1000)} s`);
const observation = readRunObservation(readFileSync(file, "utf8").trim());
const inventory = buildSourceInventory(root, compiledSourcePaths(root, processGit(root)));
const plan = planCases(suiteFile, names, []).cases;
const manifest = buildCoverageManifest({
  inventory, scope: readScope(join(root, defaultScopeFile)), scopePath: defaultScopeFile,
  plan: plan.map((item) => ({ name: item.name, mode: item.mode, captures: item.actions.filter((a) => a.type === "capture").map((a) => a.name!) })),
  runs: [observation],
});
let held = 0, lost = 0;
for (const entry of chosen.values()) {
  const shown = (id: string) => manifest.controls.some((c) => c.id === id && c.status === "observed" && c.seenIn.some((s) => s.case === entry.case));
  const done = (id: string) => id.includes("#") ? said(id) : manifest.interactions.some((i) => i.id === id && i.status === "exercised" && i.proofs.some((p) => p.case === entry.case));
  const said = (id: string) => manifest.interactions.some((i) => i.status !== "deferred" && i.prompts.some((p) => `${i.id}#${p.id}` === id && p.status === "proved" && p.proofs.some((q) => q.case === entry.case)));
  const missing = [...entry.proofs.controls.filter((id) => !shown(id)), ...entry.proofs.interactions.filter((id) => !done(id))];
  const all = entry.proofs.controls.length + entry.proofs.interactions.length;
  held += all - missing.length; lost += missing.length;
  console.log(`${missing.length === 0 ? "HOLDS" : "LOST "} ${entry.case}: ${all - missing.length} of ${all}`, missing.slice(0, 5));
}
console.log(`TOTAL declared items shown again: ${held} of ${held + lost}`);
