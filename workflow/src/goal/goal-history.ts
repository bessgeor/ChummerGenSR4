import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { goalStages } from "../evals/eval-record.js";
import { readsOldWords } from "./goal-left.js";
import { PlannedTestSchema, type PlannedTest } from "./goal-schemas.js";

/** The model of each kind of job of a step, the last one's; null when the step had none. */
export const StepModelsSchema = z.strictObject({
  plan: z.string().nullable(),
  challenge: z.string().nullable(),
  develop: z.string().nullable(),
  review: z.string().nullable(),
});
export type StepModels = z.infer<typeof StepModelsSchema>;

/**
 * One finished step toward a goal, kept over all threads: what the planner learns from and the
 * task size is tuned by.
 */
export const GoalHistoryEntrySchema = readsOldWords(z.strictObject({
  schemaVersion: z.literal(1),
  goal: z.string().min(1),
  thread: z.string().min(1),
  step: z.string().min(1),
  title: z.string().nullable(),
  preparatory: z.boolean(),
  /** The tests its plan named; absent in an entry stored before plans named any. */
  tests: z.array(PlannedTestSchema).optional(),
  outcome: z.enum(["promoted", "rejected"]),
  stage: z.enum(goalStages).nullable(),
  reason: z.string().nullable(),
  /**
   * The step ended because its captures failed to run: nothing is known about its change. Absent
   * in an entry stored before it was kept.
   */
  executionFailure: z.boolean().optional(),
  /** What the goal's measure still found before the step and after it; null when it was never built. */
  leftBefore: z.number().int().nonnegative(),
  leftAfter: z.number().int().nonnegative().nullable(),
  changedLines: z.number().int().nonnegative().nullable(),
  sizeLimit: z.number().int().positive(),
  rounds: z.number().int().nonnegative(),
  modelMilliseconds: z.number().nonnegative(),
  /** Changed files over the preferred length, too wide lines and new partial types. */
  style: z
    .strictObject({
      longFiles: z.number().int(),
      wideLines: z.number().int(),
      partialTypes: z.number().int(),
    })
    .nullable(),
  models: StepModelsSchema,
  concludedUtc: z.string(),
}));
export type GoalHistoryEntry = z.infer<typeof GoalHistoryEntrySchema>;

const namespace = (goal: string) => ["goal-step", goal];

export async function recordStep(store: BaseStore, entry: GoalHistoryEntry): Promise<void> {
  await store.put(
    namespace(entry.goal),
    `${entry.thread}/${entry.step}`,
    GoalHistoryEntrySchema.parse(entry),
  );
}

/**
 * Corrects the history for accepted steps that the thread could not merge: the next thread starts
 * without them.
 */
export async function recordUnmerged(
  store: BaseStore,
  goal: string,
  thread: string,
  unmerged: Readonly<Record<string, string>>,
): Promise<void> {
  for (const entry of await goalHistory(store, goal)) {
    const reason = unmerged[entry.step];
    if (entry.thread !== thread || reason === undefined || entry.outcome !== "promoted") continue;
    await recordStep(store, { ...entry, outcome: "rejected", stage: "promote", reason });
  }
}

/** The finished steps toward a goal, oldest first. */
export async function goalHistory(store: BaseStore, goal: string): Promise<GoalHistoryEntry[]> {
  const entries: GoalHistoryEntry[] = [];
  const page = 200;
  for (let offset = 0; ; offset += page) {
    const items = await store.search(namespace(goal), { limit: page, offset });
    entries.push(...items.map((item) => GoalHistoryEntrySchema.parse(item.value)));
    if (items.length < page) break;
  }
  return entries.sort((left, right) => (left.concludedUtc < right.concludedUtc ? -1 : 1));
}

/** The tests that the accepted steps named, each once. */
export function plannedTests(
  history: readonly Pick<GoalHistoryEntry, "outcome" | "tests">[],
): PlannedTest[] {
  const tests = history
    .filter((entry) => entry.outcome === "promoted")
    .flatMap((entry) => entry.tests ?? []);
  return [...new Map(tests.map((test) => [`${test.project} ${test.name}`, test])).values()];
}

/** The goals that steps were taken toward. */
export async function goalNames(store: BaseStore): Promise<string[]> {
  const names = new Set<string>();
  const page = 200;
  for (let offset = 0; ; offset += page) {
    const items = await store.search(["goal-step"], { limit: page, offset });
    for (const item of items) names.add(item.namespace[1]!);
    if (items.length < page) return [...names].sort();
  }
}

/** The task sizes, in changed lines, the loop tunes itself between, and the one it starts with. */
export const sizeLadder = [400, 800, 1600, 3200] as const;
const firstRung = 2;

/**
 * Rejections that a smaller task would have made less likely; a plan or a usage problem says
 * nothing about size.
 */
const tooLarge = new Set([
  "job",
  "budget",
  "patch",
  "build",
  "progress",
  "tests",
  "review",
  "saves",
  "screens",
]);

/**
 * The size of the next task: one rung down after a rejection of the change, one up after two
 * promotions in a row. A step whose captures failed to run says nothing about size.
 */
export function tunedSize(
  history: readonly Pick<
    GoalHistoryEntry,
    "outcome" | "stage" | "rounds" | "executionFailure"
  >[],
): number {
  let rung: number = firstRung;
  let promotions = 0;
  for (const { outcome, stage, rounds, executionFailure } of history) {
    if (executionFailure === true) continue;
    if (outcome === "promoted") {
      promotions++;
      if (promotions % 2 === 0) rung = Math.min(rung + 1, sizeLadder.length - 1);
    } else {
      promotions = 0;
      // Without a round there was no change that could have been too large.
      if (stage !== null && rounds > 0 && tooLarge.has(stage)) rung = Math.max(rung - 1, 0);
    }
  }
  return sizeLadder[rung]!;
}

/** How many preparatory steps may be accepted in a row before one must leave less of the measure. */
export const maximumPreparatory = 2;

export function mayPrepare(
  history: readonly Pick<GoalHistoryEntry, "outcome" | "preparatory">[],
): boolean {
  const accepted = history
    .filter((entry) => entry.outcome === "promoted")
    .slice(-maximumPreparatory);
  return accepted.length < maximumPreparatory || accepted.some((entry) => !entry.preparatory);
}

const share = (part: number, of: number) => (of === 0 ? "-" : `${Math.round((100 * part) / of)}%`);

/** The report of `npm run eval -- goal`: what the steps toward a goal cost and achieved. */
export function describeHistory(goal: string, history: readonly GoalHistoryEntry[]): string[] {
  if (history.length === 0) return [`Goal ${goal}: no step has finished yet.`];
  const promoted = history.filter((entry) => entry.outcome === "promoted");
  const removed = promoted.reduce(
    (sum, entry) => sum + entry.leftBefore - (entry.leftAfter ?? entry.leftBefore),
    0,
  );
  const minutes = history.reduce((sum, entry) => sum + entry.modelMilliseconds, 0) / 60_000;
  const stages = new Map<string, number>();
  for (const { stage } of history)
    if (stage !== null) stages.set(stage, (stages.get(stage) ?? 0) + 1);
  const clean = promoted.filter(
    ({ style }) => style !== null && style.longFiles + style.wideLines + style.partialTypes === 0,
  );
  return [
    `Goal ${goal}: ${promoted.length} of ${history.length} steps promoted ` +
      `(${share(promoted.length, history.length)}), ` +
      `${removed} fewer left, ${minutes.toFixed(0)} model minutes` +
      `${removed > 0 ? ` (${(minutes / removed).toFixed(1)} each)` : ""}.`,
    "First change accepted in " +
      `${share(promoted.filter((entry) => entry.rounds === 1).length, promoted.length)} of the ` +
      "promoted steps; " +
      `${share(clean.length, promoted.length)} keep to every preference of style.`,
    "Rejected at: " +
      `${[...stages].map(([stage, count]) => `${stage} ${count}`).join(", ") || "nothing"}.`,
    `The next task may take about ${tunedSize(history)} changed lines.`,
    ...history.map(
      (entry) =>
        `${entry.concludedUtc.slice(0, 16)} ` +
        `${entry.outcome === "promoted" ? "promoted" : `rejected at ${entry.stage}`} ` +
        `${entry.leftBefore} -> ${entry.leftAfter ?? "-"} left, ${entry.changedLines ?? "-"} ` +
        `of ${entry.sizeLimit} lines, ` +
        `${entry.rounds} rounds: ${entry.title ?? "no plan"}`,
    ),
  ];
}
