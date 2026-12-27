// Trial: runs cases of the suite on CI's machine and lists the hash of every picture, side by side.
// usage: screenshot-ci.ts <plan.json> <shard index>
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fixtureCaseFile } from "../src/cases/case-plan.js";
import { writeSuite } from "../src/cases/suite.js";
import { registryPaths } from "../src/discovery/registry.js";

type Pass = { name: string; app: string; cases: string[]; cache?: boolean; uiTree?: boolean };
const root = process.cwd();
const machines = JSON.parse(readFileSync(process.argv[2]!, "utf8")).machines as Pass[][];
const suite = join(root, "parity", "cases", "trial-suite.json");
writeSuite(fixtureCaseFile(root), registryPaths(root), suite);

// The overlay AGENTS.md describes: the sourcebooks the characters use.
const overlay = join(root, "out", "overlay");
mkdirSync(join(overlay, "settings"), { recursive: true });
const books = ["AR", "AT", "AU", "DG", "GH", "RC", "RW", "SA", "SDN", "SG", "SM", "TOD", "UCL", "UN", "WA", "WAR"];
const settings = readFileSync(join(root, "bin", "settings", "default.xml")).toString("utf16le");
const changed = settings.replace("<book>SR4</book>", `<book>SR4</book>${books.map((book) => `<book>${book}</book>`).join("")}`);
if (changed === settings) throw new Error("the overlay changes nothing");
writeFileSync(join(overlay, "settings", "default.xml"), Buffer.from(changed, "utf16le"));

const result = join(root, "out", "trial");
mkdirSync(result, { recursive: true });
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
for (const pass of machines[Number(process.argv[3])]!) {
  const folderFile = join(root, "out", `${pass.name}.txt`);
  const started = Date.now();
  const run = spawnSync(process.execPath, ["--import", "tsx", "workflow/src/steps/capture-main.ts",
    "--case-file", suite, ...pass.cases.flatMap((name) => ["--case", name]), "--settings-overlay", overlay,
    ...(pass.cache ? ["--canonical-cache", join(root, "out", "canonical-cache")] : []),
    ...(pass.uiTree ? ["--ui-tree"] : []),
    "--candidate-exe", pass.app === "original" ? copyOfOriginal() : join(root, "out", "apps", pass.app, "bin", "ChummerGenSR4.exe"),
    "--run-folder-file", folderFile], { stdio: "inherit" });
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`PASS ${pass.name}: exit ${run.status} in ${seconds} s for ${pass.cases.length} cases`);
  if (!existsSync(folderFile)) continue;
  const folder = readFileSync(folderFile, "utf8").trim();
  const { results } = JSON.parse(readFileSync(join(folder, "results.json"), "utf8"));
  for (const row of results) {
    const hash = (path?: string) => path === undefined ? null : sha(join(folder, path));
    appendFileSync(join(result, "rows.jsonl"), `${JSON.stringify({
      pass: pass.name, app: pass.app, case: row.case, capture: row.capture, passed: row.passed, reason: row.reason,
      difference: row.difference, size: row.canonicalSize, candidateSize: row.candidateSize,
      original: hash(row.canonicalCapture), candidate: hash(row.candidateCapture),
    })}\n`);
  }
  appendFileSync(join(result, "passes.jsonl"), `${JSON.stringify({ ...pass, status: run.status, seconds })}\n`);
  cpSync(folder, join(result, pass.name), { recursive: true, filter: (path) => !/[\\/](apps|fixtures|characters)([\\/]|$)/.test(path.slice(folder.length)) });
}

function copyOfOriginal(): string {
  const folder = join(root, "out", "released");
  if (!existsSync(folder)) cpSync(join(root, "bin"), folder, { recursive: true });
  return join(folder, "ChummerGenSR4.exe");
}
