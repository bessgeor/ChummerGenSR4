import { mkdirSync, writeFileSync, readFileSync, cpSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { ProcessGoalHost } from "./src/goal/goal-host.js";
const root = resolve(".");
const host = {
  lanes: ["local"],
  run: async (c: any) => {
    const t = Date.now();
    const r = spawnSync(c.command, c.args, { stdio: "inherit", cwd: root });
    console.log(`== ${c.label}: ${r.status} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    return r.status ?? 1;
  },
};
const never = () => Promise.reject(new Error("no"));
const goal = new ProcessGoalHost({ harnessRoot: root, repositoryRoot: root } as any, host as any, never as any, never as any, () => {});
await goal.prepare();
const folder = join(root, "out", "trial");
mkdirSync(folder, { recursive: true });
const app = join(root, "out", "candidate", "bin");
const old = join(folder, "old");
cpSync(app, old, { recursive: true });
const library = "ChummerGenSR4.Core.dll";
const files = [library, "ChummerGenSR4.exe"];
const same = await goal.changedMethods({ label: "same", before: old, after: app, files, output: join(folder, "same.json") });
console.log("same build:", same.length);
const edit = (path: string, from: string, to: string) => {
  const text = readFileSync(path, "utf8");
  if (!text.includes(from)) throw new Error(`${path} lacks ${from}`);
  writeFileSync(path, text.replace(from, to));
};
edit("Chummer/AppArguments.cs", process.env.EDIT_FROM!, process.env.EDIT_TO!);
spawnSync("npm run build:candidate", { shell: true, stdio: "inherit" });
const changed = await goal.changedMethods({ label: "changed", before: old, after: app, files, output: join(folder, "changed.json") });
console.log("after an edit:", JSON.stringify(changed));
for (const project of ["tests/Chummer.Tests/Chummer.Tests.csproj", "parity/tests/Parity.Tests/Parity.Tests.csproj"]) {
  const outcome = await goal.test({ label: "test", source: root, project, desktop: false, folder });
  console.log(project, outcome.passed ? outcome.tests : JSON.stringify(outcome));
  for (const instrumented of [library, null]) {
    const names = await goal.reached({ label: "reached", source: root, project, library, instrumented, folder });
    console.log("REACHED", project, instrumented, names.length, names.filter((n) => /AppArguments/.test(n)).join(" | "));
  }
}
