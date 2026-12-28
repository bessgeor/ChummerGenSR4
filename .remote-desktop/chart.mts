import { cpSync } from "node:fs";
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
for (const round of [1, 2])
  for (const captures of round === 1 ? [null] : [["karma-and-nuyen"]])
    for (const name of ["career-Шпала - карьера", "career-mage_optional_career", "career-technotest - career", "career-test_adept", "career-Шпала - карьера"]) {
      const { status } = await hostLevelCapture(paths, machine.host, createScratchFolder)({
        label: `round ${round} ${name}`, cases: [name], captures, candidateExecutable: join(copy, "ChummerGenSR4.exe"),
        options: captureOptions({ caseFile: join(paths.repositoryRoot, "parity/cases/characters.json"), settingsOverlay: machine.overlay(), threshold: null, canonicalCache: null }),
      });
      console.log(`round ${round} ${name}: status ${status}`);
    }
