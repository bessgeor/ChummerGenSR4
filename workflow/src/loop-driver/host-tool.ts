// What a retro says the loop lacks, built on this machine while a thread of the loop runs.
import { join } from "node:path";
import { goalsOpen } from "../goal/goals-here.js";
import type { WorkflowPaths } from "../paths.js";
import type { PullRequestHost } from "../publication/pull-request-host.js";
import { copyEvidence, dueTool, type DueTool } from "../retro/due-tool.js";
import { allFindings } from "../retro/look-back.js";
import { readRetros } from "../retro/retro-history.js";
import { recordedGoals } from "../retro/run-goals.js";
import { toolObjection, waitingTool } from "../self/build-tool.js";
import { readTools } from "../self/tool-history.js";
import type { BesideJob, BesideResult } from "./beside-round.js";
import { storedRecords } from "./host-retro.js";

/** What the loop should build after a retro, or revise of what it built, or null. `run` gives it what it uses here. */
export function toolWork(
  paths: WorkflowPaths,
  now: () => Date,
  program: { readonly host: PullRequestHost; readonly isLimited: () => boolean },
  run: (due: DueTool | null, ending: AbortSignal) => Promise<BesideResult>,
): BesideJob | null {
  const selfFolder = join(paths.repositoryRoot, "out", "self");
  const waiting = waitingTool(selfFolder);
  if (waiting !== null) {
    return {
      kind: "tool",
      reason: `the tool ${waiting.toolId} still has to be opened as a pull request`,
      run: (ending) => run(null, ending),
    };
  }
  const open = toolObjection(program.host, selfFolder, now(), program.isLimited);
  if (open !== null) {
    return {
      kind: "tool",
      reason: `the proposal ${open.pull.url} needs a revision for ${open.objection.what}`,
      run: (ending) => run(null, ending),
    };
  }
  const hasDebt = readRetros(paths).some(
    (retro) => !retro.trial && retro.answer.findings.some(({ exit }) => exit === "tooling-debt"),
  );
  if (!hasDebt) return null;
  const records = storedRecords(paths.store);
  const findings = allFindings({ paths, records, now: now() });
  const goals = recordedGoals(paths);
  const due = dueTool(findings, readTools(selfFolder), records, goals, goalsOpen(paths), now());
  if (due === null) return null;
  return {
    kind: "tool",
    reason: `the goal ${due.goal} lacks a tool: ${due.finding.title}`,
    run: (ending) => run(due, ending),
  };
}

/** Copies the jobs that show a finding, as they are recorded by now. */
export const evidenceFrom = (paths: WorkflowPaths) => (due: DueTool, folder: string) =>
  copyEvidence(paths, due, storedRecords(paths.store), folder);
