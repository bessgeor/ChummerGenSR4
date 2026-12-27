// Checks that a build and its source keep every goal that was met, for CI and by hand.
//   node --import tsx workflow/src/goal/check-guarded.ts <project folder> <folder of the built app>
// It needs the built `Parity.ModelClosure` once a goal that changes the source was met. Exit
// status: 0 every goal still holds; 1 one is broken, or a record does not fit its goal's file;
// 2 wrong usage or a check that could not run.
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { brokenWaysOf } from "../coverage/source-ways.js";
import { harnessRoot } from "../harness-root.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";
import type { SourceGoal } from "./goal-file.js";
import { checkGuarded } from "./guarded-goals.js";
import { ClosureReportSchema, closureArguments, type ClosureReport } from "./model-assessment.js";

const built = "parity/src/Parity.ModelClosure/bin/Release/net10.0/Parity.ModelClosure.dll";

function closureOf({ name, measure }: SourceGoal, app: string): ClosureReport {
  const scratch = createScratchFolder("guarded-goal-");
  try {
    const output = join(scratch.path, "closure.json");
    const tool = [join(harnessRoot, built)];
    const run = spawnSync(
      "dotnet",
      [...tool, ...closureArguments(measure, join(app, measure.assembly), output)],
      { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"] },
    );
    // 1 says that the report lists findings, which are judged here.
    if (run.status !== 0 && run.status !== 1) {
      const why = run.error?.message ?? run.stderr.trim();
      throw new SetupError(`The goal ${name} could not be measured (exit ${run.status}): ${why}`);
    }
    return readDocument(output, ClosureReportSchema);
  } finally {
    scratch.remove();
  }
}

const [project, app] = process.argv.slice(2);
if (project === undefined || app === undefined) {
  console.error("usage: check-guarded.ts <project folder> <folder of the built app>");
  process.exitCode = 2;
} else {
  try {
    const root = resolve(project);
    const { kept, problems } = checkGuarded(
      root,
      (goal) => closureOf(goal, resolve(app)),
      (goal) => brokenWaysOf(root, goal),
    );
    for (const problem of problems) console.error(problem);
    console.log(`Met goals this build keeps: ${kept.length === 0 ? "none" : kept.join(", ")}`);
    process.exitCode = problems.length === 0 ? 0 : 1;
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
