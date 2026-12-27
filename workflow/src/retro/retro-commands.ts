import { CommandOptions } from "../evals/command-options.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { retroNumbers, type HarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import { nextRetroAt, runCounts, type RunCounts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";

export const retroUsage = `Usage: npm run retro -- <command>

  counts    for each kind of model job: its runs, how many count toward its next retro, and
            when that retro is due by workflow/harness.yaml. It runs no model and writes nothing

A run counts once everything that follows from it has ended. Runs that a usage limit or the
machine cut short do not count, and neither do those of an earlier prompt version or model.

Exit status: 0 done, 3 setup error.`;

/** What the retro commands use; the composition root makes the real ones. */
export type RetroContext = {
  readonly records: () => Promise<readonly EvalRecord[]>;
  readonly ends: () => RunEnds;
  readonly settings: () => HarnessSettings;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

function countsLine(counts: RunCounts, settings: HarnessSettings): string {
  const { jobKind, all, cutShort, earlier, open, counted } = counts;
  if (all === 0) return `${jobKind}: no runs`;
  const at = nextRetroAt(retroNumbers(settings, jobKind), 0);
  const left = [
    ...(open > 0 ? [`${open} not ended`] : []),
    ...(cutShort > 0 ? [`${cutShort} cut short`] : []),
    ...(earlier > 0 ? [`${earlier} of an earlier version or model`] : []),
  ];
  const next =
    counted.length >= at ? "a retro is due" : `next retro at ${at}, ${at - counted.length} to go`;
  const rest = left.length === 0 ? "" : ` (${left.join(", ")})`;
  return `${jobKind}: ${counted.length} of ${all} runs count${rest}; ${next}`;
}

/** Runs one command of `npm run retro` and returns its exit status. */
export async function runRetroCommand(
  args: readonly string[],
  context: RetroContext,
): Promise<number> {
  const [command, ...rest] = args;
  if (command === "--help") {
    context.log(retroUsage);
    return 0;
  }
  if (command !== "counts")
    throw new SetupError(
      `Unknown retro command '${command ?? ""}'. See npm run retro -- --help.`,
    );
  CommandOptions.parse("counts", rest, [], [], "npm run retro -- --help");
  const settings = context.settings();
  for (const counts of runCounts(await context.records(), context.ends(), context.now()))
    context.log(countsLine(counts, settings));
  return 0;
}
