import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const load = (p: string) => import(pathToFileURL(resolve("workflow/src", p)).href);
const { readMethodRuns } = await load("coverage/method-runs.ts");
const { readRunObservation } = await load("inventory/run-observations.ts");
const sha = (x: string | Buffer) => createHash("sha256").update(x).digest("hex");
const root = resolve("../answer");
const answer = JSON.parse(readFileSync(join(root, "answer.json"), "utf8"));
console.log("CHECK app", answer.result.app, "environment", answer.environment);
const lists = resolve("../project/out/candidate");
for (const f of readdirSync(lists).filter((n) => n.endsWith(".json"))) console.log("CHECK list", f, sha(readFileSync(join(lists, f))));
for (const { run, status } of answer.result.runs) {
  const folder = join(root, "runs", run);
  const seen = readRunObservation(folder);
  const noted = readMethodRuns(folder);
  const compared = spawnSync("dotnet", ["run", "--project", "parity/src/Parity.Compare", "-c", "Release", "--", "--run", folder], { encoding: "utf8" });
  console.log("CHECK", seen.cases[0].case, "status", status, "same", seen.candidateSha256 === answer.result.app, "trees", seen.cases[0].captures.filter((c: any) => c.nodes).length,
    "methods", noted[0]?.methods.length, sha(JSON.stringify(noted[0]?.methods ?? null)).slice(0, 12), "compare", compared.status, "top", readdirSync(folder).join(" "));
}
