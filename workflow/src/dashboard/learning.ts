import type { EvalRecord } from "../evals/eval-record.js";
import type { HarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { costReport } from "../retro/costs.js";
import { nextRetroOf, readRetros } from "../retro/retro-history.js";
import type { RetroDocument } from "../retro/retro-schemas.js";
import { runCounts } from "../retro/run-counts.js";
import { recordedEnds } from "../retro/run-ends.js";
import { recordedGoals } from "../retro/run-goals.js";
import type { LearningView, RetroView } from "./learning-view.js";

export type LearningSources = {
  readonly paths: WorkflowPaths;
  /** The eval records; the agents' answers may be left out. */
  readonly records: () => Promise<readonly EvalRecord[]>;
  readonly settings: () => HarnessSettings;
  readonly now: () => Date;
};

/** How many retros the page lists at most. */
const shownRetros = 20;

function retroView({ answer, runs, ...retro }: RetroDocument): RetroView {
  return {
    retroId: retro.retroId,
    jobKind: retro.jobKind,
    trial: retro.trial,
    endedUtc: retro.endedUtc,
    runs: Object.keys(runs).length,
    reason: answer.reason,
    findings: answer.findings.map((finding) => ({
      ...finding,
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
  const numbers = settings();
  return {
    costs: costReport(recent, recordedGoals(paths)),
    jobs: runCounts(all, recordedEnds(paths), now())
      .filter((counts) => counts.all > 0)
      .map((counts) => ({
        jobKind: counts.jobKind,
        runs: counts.all,
        counted: counts.counted.length,
        nextAt: nextRetroOf(counts, numbers, retros),
      })),
    retros: retros.slice(-shownRetros).reverse().map(retroView),
  };
}
