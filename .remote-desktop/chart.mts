import { cpSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
const src = "../../harness/workflow/src/";
const { workflowPaths } = await import(src + "paths.ts");
const { projectRoot } = await import(src + "project-root.ts");
const { RemoteMachine, captureOptions } = await import(src + "remote-desktop/remote-machine.ts");
const { hostLevelCapture } = await import(src + "widening/level-capture.ts");
const { createScratchFolder } = await import(src + "host/scratch-folder.ts");
const paths = workflowPaths(projectRoot);
const machine = new RemoteMachine(paths, (line: string) => console.log(line));
await machine.buildTools();
const copy = join(paths.repositoryRoot, "out", "originals", "app");
cpSync(paths.canonicalApp, copy, { recursive: true });
const how = process.env.HOW;
const shell = (file: string) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(import.meta.dirname, file)], { stdio: "inherit" });
if (how === "text") shell("warm-text.ps1");
if (how === "chart") shell("warm-chart.ps1");
if (how === "idle") await new Promise((done) => setTimeout(done, 8 * 60_000));
const names = how === "other" ? ["career-test_adept", "career-Шпала - карьера"] : ["career-Шпала - карьера", "career-test_adept"];
for (const name of names) {
  const { status } = await hostLevelCapture(paths, machine.host, createScratchFolder)({
    label: `${how} ${name}`, cases: [name], captures: how === "filtered" ? ["karma-and-nuyen"] : null, candidateExecutable: join(copy, "ChummerGenSR4.exe"),
    options: captureOptions({ caseFile: join(paths.repositoryRoot, "parity/cases/characters.json"), settingsOverlay: machine.overlay(), threshold: null, canonicalCache: null }),
  });
  console.log(`${how} ${name}: status ${status}`);
}
shell("warm-chart.ps1");
