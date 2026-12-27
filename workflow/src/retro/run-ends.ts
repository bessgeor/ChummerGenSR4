import { existsSync } from "node:fs";
import { join } from "node:path";
import { discoveryPaths } from "../discovery/discovery-paths.js";
import type { EvalRecord } from "../evals/eval-record.js";
import type { WorkflowPaths } from "../paths.js";
import { readAbilities } from "../self/ability-history.js";
import { readRepairs } from "../self/failure.js";
import { readTools } from "../self/tool-history.js";

/** Whether everything that follows from a run has ended; null when nothing on disk says so. */
export type RunEnds = (record: EvalRecord) => boolean | null;

/** The outcomes that still wait for CI or for a person. */
const open: readonly string[] = ["waiting", "proposed"];

/**
 * Reads the ends of runs from what the harness writes when its work ends: the last document of a
 * workflow or discovery thread, and the history of the repairs, abilities and tools of its code.
 */
export function recordedEnds(paths: WorkflowPaths): RunEnds {
  const selfFolder = join(paths.repositoryRoot, "out", "self");
  const outcomes = new Map<string, string>([
    ...readRepairs(selfFolder).map((repair) => [repair.repairId, repair.outcome] as const),
    ...readAbilities(selfFolder).map((ability) => [ability.abilityId, ability.outcome] as const),
    ...readTools(selfFolder).map((tool) => [tool.toolId, tool.outcome] as const),
  ]);
  const discovery = discoveryPaths(paths.repositoryRoot);
  const concluded = new Map<string, true | null>();
  const threadEnd = (threadId: string): true | null => {
    const known = concluded.get(threadId);
    if (known !== undefined) return known;
    const ended =
      existsSync(join(paths.threadFolder(threadId), "outcome.json")) ||
      existsSync(discovery.thread(threadId).document);
    concluded.set(threadId, ended ? true : null);
    return ended ? true : null;
  };
  return (record) => {
    const outcome = outcomes.get(record.threadId);
    // Work that a crash cut off stays `running` for good, so `running` says nothing.
    if (outcome !== undefined) return outcome === "running" ? null : !open.includes(outcome);
    if (record.labels.discovery !== null) return true;
    return threadEnd(record.threadId);
  };
}
