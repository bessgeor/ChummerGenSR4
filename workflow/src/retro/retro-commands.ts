import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { jobKinds } from "../agents/agent-job.js";
import { CommandOptions } from "../evals/command-options.js";
import type { EvalRecord } from "../evals/eval-record.js";
import type { HarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import type { Tool } from "../self/tool-history.js";
import { costLines, costReport } from "./costs.js";
import { leftToPerson } from "./due-tool.js";
import type { allFindings } from "./look-back.js";
import { nextRetroOf } from "./retro-history.js";
import type { RetroRequest, RetroResult } from "./retro-job.js";
import type { RetroDocument } from "./retro-schemas.js";
import { runCounts, type Counts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";
import type { RunGoals } from "./run-goals.js";
import { successNowText, successText } from "./success.js";
import { goalTopic, isTaskKind, taskKinds, type RetroSubject, type RetroTopic } from "./task-kinds.js";
import { taskCounts, type Task } from "./tasks.js";

export const retroUsage = `Usage: npm run retro -- <command>

  counts    for each kind of model job and of task: how many there are, how many count toward
            the next retro, and when that is due by workflow/harness.yaml
  costs [--days <n>]
            what the model jobs cost, of the last n days or since the first record: by job kind,
            by block (a discovery, the diagnosis or fix of a difference, a goal step, a change of
            the harness, an eval run) and by goal
  findings  what the harness's retros found, with the number that shows whether it was solved:
            when it was found, its target, where it stands over the runs or tasks since, what the
            loop built for it, and which it leaves to a person
  run (--job <kind> | --task <kind> | --goal <name>) [--model <model>] [--before <utc time>]
      [--source <folder>]
            looks back on the runs of a job kind, or on whole tasks (fix, goal-step, discovery
            or harness-change), since their last retro, whether one is due or not: a model job
            reads them and what followed, and names what keeps going wrong. With --goal it looks
            back on the whole way to a goal; while the goal is worked on, that is a trial. The
            findings are stored in out/retro/<id>/retro.json, and a loop with --self-repair builds
            what they lack for a goal that is still worked on. With one of the last three options
            it is a trial, which later retros and the loop ignore: another model, only what
            finished before a time, or other code to read, such as a checkout from the time of
            the runs.

counts, costs and findings run no model and write nothing.

A run counts once everything that follows from it has ended. Runs that a usage limit or the
machine cut short do not count, and neither do those of an earlier prompt version or model.
A task counts once it has ended, whatever prompts its jobs had.

Costs are at API prices; on a subscription nobody pays them. Where a provider reports no cost,
it is worked out from the tokens and a price list.

Exit status: 0 done, 1 the retro gave no valid answer, 3 setup error.`;

/** What the retro commands use; the composition root makes the real ones. */
export type RetroContext = {
  readonly records: () => Promise<readonly EvalRecord[]>;
  readonly ends: () => RunEnds;
  readonly goals: () => RunGoals;
  /** The approved goals that are not met yet. */
  readonly openGoals: () => ReadonlySet<string>;
  readonly retros: () => readonly RetroDocument[];
  readonly findings: (records: readonly EvalRecord[]) => ReturnType<typeof allFindings>;
  readonly retro: (request: RetroRequest) => Promise<RetroResult>;
  readonly settings: () => HarnessSettings;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

function countsLine<T extends EvalRecord | Task>(
  counts: Counts<RetroTopic, T>,
  settings: HarnessSettings,
  retros: readonly RetroDocument[],
): string {
  const { topic, all, cutShort, earlier, open, counted } = counts;
  const pieces = isTaskKind(topic) ? "tasks" : "runs";
  if (all === 0) return `${topic}: no ${pieces}`;
  const at = nextRetroOf(counts, settings, retros);
  const left = [
    ...(open.length > 0 ? [`${open.length} not ended`] : []),
    ...(cutShort > 0 ? [`${cutShort} cut short`] : []),
    ...(earlier > 0 ? [`${earlier} of an earlier version or model`] : []),
  ];
  const next =
    counted.length >= at ? "a retro is due" : `next retro at ${at}, ${at - counted.length} to go`;
  const rest = left.length === 0 ? "" : ` (${left.join(", ")})`;
  return `${topic}: ${counted.length} of ${all} ${pieces} count${rest}; ${next}`;
}

type Command = (args: readonly string[], context: RetroContext) => Promise<number>;

const helpCommand = "npm run retro -- --help";

const counts: Command = async (args, context) => {
  CommandOptions.parse("counts", args, [], [], helpCommand);
  const settings = context.settings();
  const retros = context.retros();
  const past = [await context.records(), context.ends(), context.now()] as const;
  for (const found of runCounts(...past)) context.log(countsLine(found, settings, retros));
  for (const found of taskCounts(...past)) context.log(countsLine(found, settings, retros));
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

/** The findings as lines, with the runs that show them. */
function retroLines({ retroId, answer, runs }: RetroDocument): string[] {
  return [
    `${retroId}: ${answer.reason}`,
    ...answer.findings.flatMap((finding, index) => [
      `${index + 1}. ${finding.title} (${finding.exit})`,
      `   ${finding.problem}`,
      `   Extent: ${finding.extent}`,
      ...finding.runs.map((shown) => `   ${runs[shown.run]}: ${shown.why}`),
      `   Proposal: ${finding.proposal}`,
      ...(finding.success === null ? [] : [`   Success: ${successText(finding.success)}`]),
    ]),
  ];
}

/** What was built for a finding, in a line. */
function toolText({ goal, title, outcome, pullRequest, reason }: Tool): string {
  const what = title === "" ? "a tool" : `"${title}"`;
  const why = [pullRequest, reason].filter((text) => text !== null).join(", ");
  return `built for the goal ${goal}: ${what}, ${outcome}${why === "" ? "" : `, ${why}`}`;
}

const findings: Command = async (args, context) => {
  CommandOptions.parse("findings", args, [], [], helpCommand);
  const records = await context.records();
  const retros = context.findings(records);
  const left = leftToPerson(retros, records, context.goals(), context.openGoals());
  const all = retros.filter((retro) => retro.findings.length > 0);
  if (all.length === 0) context.log("No retro has found anything yet.");
  for (const { retro, findings: found } of all) {
    context.log(`${retro.topic}, ${retro.retroId}:`);
    for (const finding of found) {
      const { title, exit, success, now, tools } = finding;
      context.log(`- ${title} (${exit})`);
      if (success === null || now === null) context.log("  no measure");
      else context.log(`  ${successText(success)}; ${successNowText(now, success)}`);
      for (const tool of tools) context.log(`  ${toolText(tool)}`);
      const why = left.get(finding);
      if (why !== undefined) context.log(`  left to a person: ${why}`);
    }
  }
  return 0;
};

/** What the retro asked for is about. */
function topicOf(job: string | null, task: string | null, goal: string | null): RetroSubject {
  if ([job, task, goal].filter((given) => given !== null).length !== 1)
    throw new SetupError("Give one of --job, --task and --goal.");
  if (goal !== null) return goalTopic(goal);
  const [option, kinds, given] =
    task === null ? ["--job", jobKinds, job] : ["--task", taskKinds, task];
  const topic = (kinds as readonly RetroTopic[]).find((kind) => kind === given);
  if (topic === undefined)
    throw new SetupError(`${option} must be one of ${kinds.join(", ")}, got '${given}'.`);
  return topic;
}

const run: Command = async (args, context) => {
  const names = ["job", "task", "goal", "model", "before", "source"];
  const options = CommandOptions.parse("run", args, names, [], helpCommand);
  const topic = topicOf(options.text("job"), options.text("task"), options.text("goal"));
  const before = options.text("before");
  if (before !== null && Number.isNaN(Date.parse(before)))
    throw new SetupError(`--before must be a time such as 2026-12-26T04:08:00Z, got '${before}'.`);
  const source = options.text("source");
  if (source !== null && !existsSync(join(source, "agents")))
    throw new SetupError(`--source must be a folder workflow/src, got '${source}'.`);
  const result = await context.retro({
    topic,
    records: await context.records(),
    model: options.text("model"),
    before: before === null ? null : new Date(before).toISOString(),
    sourceFolder: source === null ? null : resolve(source),
  });
  if (!result.ok) {
    context.log(`The retro gave no valid answer: ${result.message}`);
    return 1;
  }
  for (const line of retroLines(result.retro)) context.log(line);
  return 0;
};

const commands: Readonly<Record<string, Command>> = { counts, costs, findings, run };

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
  const found = Object.hasOwn(commands, command ?? "") ? commands[command!] : undefined;
  if (found === undefined)
    throw new SetupError(`Unknown retro command '${command ?? ""}'. See ${helpCommand}.`);
  return found(rest, context);
}
