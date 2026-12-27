import { CommandOptions } from "../evals/command-options.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { retroNumbers, type HarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import { costLines, costReport } from "./costs.js";
import { nextRetroAt, runCounts, type RunCounts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";
import type { RunGoals } from "./run-goals.js";

export const retroUsage = `Usage: npm run retro -- <command>

  counts    for each kind of model job: its runs, how many count toward its next retro, and
            when that retro is due by workflow/harness.yaml
  costs [--days <n>]
            what the model jobs cost, of the last n days or since the first record: by job kind,
            by block (a discovery, the diagnosis or fix of a difference, a goal step, a change of
            the harness, an eval run) and by goal

The commands run no model and write nothing.

A run counts once everything that follows from it has ended. Runs that a usage limit or the
machine cut short do not count, and neither do those of an earlier prompt version or model.

Costs are at API prices; on a subscription nobody pays them. Where a provider reports no cost,
it is worked out from the tokens and a price list.

Exit status: 0 done, 3 setup error.`;

/** What the retro commands use; the composition root makes the real ones. */
export type RetroContext = {
  readonly records: () => Promise<readonly EvalRecord[]>;
  readonly ends: () => RunEnds;
  readonly goals: () => RunGoals;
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

type Command = (args: readonly string[], context: RetroContext) => Promise<number>;

const helpCommand = "npm run retro -- --help";

const counts: Command = async (args, context) => {
  CommandOptions.parse("counts", args, [], [], helpCommand);
  const settings = context.settings();
  for (const found of runCounts(await context.records(), context.ends(), context.now()))
    context.log(countsLine(found, settings));
  return 0;
};

const costs: Command = async (args, context) => {
  const options = CommandOptions.parse("costs", args, ["days"], [], helpCommand);
  const days = options.number("days", Infinity, 1, 100_000, true);
  const from = context.now().getTime() - days * 86_400_000;
  const records = (await context.records()).filter(
    (record) => Date.parse(record.finishedUtc) >= from,
  );
  for (const line of costLines(costReport(records, context.goals()))) context.log(line);
  return 0;
};

const commands: Readonly<Record<string, Command>> = { counts, costs };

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
  const run = Object.hasOwn(commands, command ?? "") ? commands[command!] : undefined;
  if (run === undefined)
    throw new SetupError(`Unknown retro command '${command ?? ""}'. See ${helpCommand}.`);
  return run(rest, context);
}
