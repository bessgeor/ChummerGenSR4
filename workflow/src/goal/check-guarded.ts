// Checks that a build keeps every goal that was met, for CI and by hand.
//   node --import tsx workflow/src/goal/check-guarded.ts <project folder> <folder of the built app>
// Once a goal that changes the source was met it needs the parity tools, built, and dotnet for the
// quick tests that keep such a goal. Exit status: 0 every such goal still holds; 1 one is broken, or a record does not fit its goal's file;
// 2 wrong usage or a check that could not run.
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { harnessRoot } from "../harness-root.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";
import type { SourceGoal } from "./goal-file.js";
import type { HostCommand, HostRunner } from "../host/host-runner.js";
import type { WorkflowPaths } from "../paths.js";
import { ProcessGoalHost } from "./goal-host.js";
import { checkGuarded } from "./guarded-goals.js";
import { measureQuickTests, quickProjects, type QuickTests } from "./quick-tests.js";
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

/** Runs one program after the other, with its output shown. */
const oneByOne: HostRunner = {
  lanes: [],
  run: async ({ label, command, args }: HostCommand) => {
    const { status, error } = spawnSync(command, [...args], { stdio: "inherit" });
    if (error !== undefined) throw new SetupError(`${label} could not run: ${error.message}`);
    return status ?? 1;
  },
};

async function quickTestsOf(
  goal: SourceGoal,
  source: string,
  app: string,
): Promise<QuickTests | string | null> {
  if (goal.quickTests === undefined) return null;
  const unused = () => Promise.reject(new Error("a check of met goals builds and captures nothing"));
  const paths = { harnessRoot, repositoryRoot: source } as WorkflowPaths;
  const host = new ProcessGoalHost(paths, oneByOne, unused, unused);
  const label = `goal ${goal.name}`;
  const scratch = createScratchFolder("guarded-goal-");
  try {
    const folder = scratch.path;
    for (const project of quickProjects(goal)) {
      const tested = await host.test({ label, source, project, desktop: false, folder });
      if (!tested.passed)
        return `The tests that keep the goal ${goal.name} fail: ${tested.failures.join("\n")}`;
    }
    return await measureQuickTests(host, goal, { label, source, app, folder });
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
    const { kept, problems } = await checkGuarded(resolve(project), {
      closure: (goal) => closureOf(goal, resolve(app)),
      quickTests: (goal) => quickTestsOf(goal, resolve(project), resolve(app)),
    });
    for (const problem of problems) console.error(problem);
    console.log(`Met goals this build keeps: ${kept.length === 0 ? "none" : kept.join(", ")}`);
    process.exitCode = problems.length === 0 ? 0 : 1;
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
