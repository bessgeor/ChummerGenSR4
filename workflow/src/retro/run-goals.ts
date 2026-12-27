import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EvalRecord } from "../evals/eval-record.js";
import type { WorkflowPaths } from "../paths.js";
import { readAbilities } from "../self/ability-history.js";
import { readTools } from "../self/tool-history.js";
import { readDocument } from "../steps/read-document.js";

/** The name of the goal a job worked for; null for none, undefined when nothing on disk says it. */
export type RunGoals = (record: EvalRecord) => string | null | undefined;

/** What a thread's `outcome.json` says of its goal; absent before goals existed. */
const OutcomeSchema = z.looseObject({
  goal: z
    .looseObject({
      name: z.string().min(1),
      /** The coverage goal that comes first. */
      coverage: z.looseObject({ goal: z.string().min(1), met: z.boolean() }).optional(),
    })
    .nullish(),
});

/**
 * Reads the goal of a job from its record, or from its thread's `outcome.json` when the record was
 * stored before it named the goal. What the harness builds after a retro works for the goal that
 * the retro's finding is about. A discovery, and an ability the
 * harness builds because its cases cannot reach something, work for the coverage goal while the
 * thread's goal waits for it. A repair of the harness's own code, a tuning and an eval work for
 * no goal.
 */
export function recordedGoals(paths: WorkflowPaths): RunGoals {
  const selfFolder = join(paths.repositoryRoot, "out", "self");
  const tools = new Map(readTools(selfFolder).map((tool) => [tool.toolId, tool.goal] as const));
  const threads = new Map(
    readAbilities(selfFolder).map(
      (ability) => [ability.abilityId, ability.thread] as const,
    ),
  );
  const outcomes = new Map<string, z.infer<typeof OutcomeSchema> | null>();
  const outcomeOf = (threadId: string) => {
    const known = outcomes.get(threadId);
    if (known !== undefined) return known;
    const path = join(paths.threadFolder(threadId), "outcome.json");
    const outcome = existsSync(path) ? readDocument(path, OutcomeSchema) : null;
    outcomes.set(threadId, outcome);
    return outcome;
  };
  return (record) => {
    if (record.goal !== undefined) return record.goal;
    const tool = tools.get(record.threadId);
    if (tool !== undefined) return tool;
    const ability = threads.get(record.threadId);
    if (record.origin !== "workflow" || ["tune", "retro"].includes(record.jobKind)) return null;
    if (record.subject.kind === "self-repair" && ability === undefined) return null;
    const discovery = /^disc-(.+?)(?:-ahead)?$/.exec(record.threadId)?.[1];
    const outcome = outcomeOf(ability ?? discovery ?? record.threadId);
    if (outcome === null) return undefined;
    const goal = outcome.goal ?? null;
    const covers = ability !== undefined || discovery !== undefined;
    if (covers && goal?.coverage?.met === false) return goal.coverage.goal;
    return goal?.name ?? null;
  };
}
