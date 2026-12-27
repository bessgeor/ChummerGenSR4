import { join } from "node:path";
import type { EvalRecord } from "../evals/eval-record.js";
import type { HarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { costReport } from "../retro/costs.js";
import { nextRetroOf, readRetros } from "../retro/retro-history.js";
import type { RetroDocument } from "../retro/retro-schemas.js";
import { runCounts, type Counts } from "../retro/run-counts.js";
import { recordedEnds } from "../retro/run-ends.js";
import { recordedGoals } from "../retro/run-goals.js";
import { successText } from "../retro/success.js";
import type { RetroTopic } from "../retro/task-kinds.js";
import { readTools, toolsFor, type Tool } from "../self/tool-history.js";
import { taskCounts, type Task } from "../retro/tasks.js";
import type { LearningView, NextRetroView, RetroView } from "./learning-view.js";

export type LearningSources = {
  readonly paths: WorkflowPaths;
  /** The eval records; the agents' answers may be left out. */
  readonly records: () => Promise<readonly EvalRecord[]>;
  readonly settings: () => HarnessSettings;
  readonly now: () => Date;
};

/** How many retros the page lists at most. */
const shownRetros = 20;

function retroView(
  { answer, runs, ...retro }: RetroDocument,
  tools: readonly Tool[],
): RetroView {
  return {
    retroId: retro.retroId,
    topic: retro.topic,
    trial: retro.trial,
    endedUtc: retro.endedUtc,
    runs: Object.keys(runs).length,
    reason: answer.reason,
    findings: answer.findings.map((finding) => ({
      ...finding,
      success: finding.success === null ? null : successText(finding.success),
      tools: toolsFor(tools, retro.retroId, finding.title).map((tool) => ({
        title: tool.title,
        goal: tool.goal,
        outcome: tool.outcome,
        pullRequest: tool.pullRequest,
      })),
      runs: finding.runs.map(({ run, why }) => ({ record: runs[run] ?? run, why })),
    })),
  };
}

/** What `npm run retro -- costs` and `counts` say, with the costs of the last days or of all. */
export async function takeLearning(
  { paths, records, settings, now }: LearningSources,
  days: number | null,
): Promise<LearningView> {
  const all = await records();
  const from = days === null ? -Infinity : now().getTime() - days * 86_400_000;
  const recent = all.filter((record) => Date.parse(record.finishedUtc) >= from);
  const retros = readRetros(paths);
  const tools = readTools(join(paths.repositoryRoot, "out", "self"));
  const numbers = settings();
  const ends = recordedEnds(paths);
  const next = <T extends EvalRecord | Task>(counts: Counts<RetroTopic, T>): NextRetroView => ({
    topic: counts.topic,
    all: counts.all,
    counted: counts.counted.length,
    nextAt: nextRetroOf(counts, numbers, retros),
  });
  return {
    costs: costReport(recent, recordedGoals(paths)),
    jobs: runCounts(all, ends, now()).map(next).filter((view) => view.all > 0),
    tasks: taskCounts(all, ends, now()).map(next).filter((view) => view.all > 0),
    retros: retros.slice(-shownRetros).reverse().map((retro) => retroView(retro, tools)),
  };
}
