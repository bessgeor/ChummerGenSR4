import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { PlannedCase } from "../cases/case-plan.js";
import type { CoverageGoal } from "../goal/goal-file.js";
import type { SourceInventory } from "../inventory/source-inventory-document.js";
import { sha256Lines, sha256Text } from "../steps/fingerprint.js";
import { measureNames, type MeasureName } from "./coverage-measure.js";
import { isReached, measureOf } from "./coverage-report.js";

const items = z.array(z.string().min(1)).min(1);

/**
 * How each item that a met coverage goal counts is reached: by which stored case. One case is named
 * for an item, also when several reach it.
 */
export const DeclaredWaysSchema = z.strictObject({
  schemaVersion: z.literal(1),
  goal: z.string().min(1),
  cases: z.record(
    z.string().min(1),
    z.strictObject({
      /** What the case did when it reached them, see `waySha256`. */
      sha256: z.string().min(1),
      reaches: z.partialRecord(z.enum(measureNames), items),
    }),
  ),
});
export type DeclaredWays = z.infer<typeof DeclaredWaysSchema>;

/** For each measure the items, each with the case that reaches it. */
export type Reached = Readonly<Record<MeasureName, ReadonlyMap<string, string>>>;

/** The measures whose items the source of the app lists; the original's methods never change. */
export type ScreenItems = Readonly<
  Record<"controls" | "actions" | "messages" | "tooltips", readonly string[]>
>;

/** Where the repository keeps the ways of a met goal. */
export function waysPath(name: string): string {
  return `workflow/goals/ways/${name}.json`;
}

/** Where this machine keeps them beside the goal's runs. */
export function keptWaysPath(folder: string, goal: Pick<CoverageGoal, "name">): string {
  return join(folder, `${goal.name}-ways.json`);
}

/** What a case does: its actions, and its character as every checkout has it. */
export function waySha256({ name, mode, actions, fixturePath }: PlannedCase): string {
  const character = readFileSync(fixturePath, "utf8").replaceAll("\r\n", "\n");
  return sha256Lines([name, mode, sha256Text(character), JSON.stringify(actions)]);
}

export function declareWays(
  goal: CoverageGoal,
  suite: readonly PlannedCase[],
  reached: Reached,
): DeclaredWays {
  const cases: DeclaredWays["cases"] = {};
  for (const item of suite) {
    const reaches: DeclaredWays["cases"][string]["reaches"] = {};
    for (const measure of measureNames) {
      const own = [...reached[measure]].filter(([, by]) => by === item.name).map(([name]) => name);
      if (own.length > 0) reaches[measure] = own.sort();
    }
    if (Object.keys(reaches).length > 0) cases[item.name] = { sha256: waySha256(item), reaches };
  }
  return { schemaVersion: 1, goal: goal.name, cases };
}

/** Why a declared case is no way any more, or null while it is one. */
function faultOf(
  name: string,
  sha256: string,
  suite: ReadonlyMap<string, PlannedCase>,
  controls: ReadonlySet<string>,
): string | null {
  const item = suite.get(name);
  if (item === undefined) return "no case file has it";
  if (waySha256(item) !== sha256) return "its actions or its character changed";
  const gone = item.actions.flatMap(({ control }) =>
    control === undefined || controls.has(control) ? [] : [control],
  );
  return gone.length === 0 ? null : `it uses ${gone[0]}, which the source does not have`;
}

const shown = 20;

/** The first of the lines, and how many more there are. */
function firstOf(lines: readonly string[]): string[] {
  const more = lines.length > shown ? [`  and ${lines.length - shown} more`] : [];
  return [...lines.slice(0, shown).map((line) => `  ${line}`), ...more];
}

export type WaysInput = {
  readonly goal: CoverageGoal;
  readonly ways: DeclaredWays;
  readonly suite: readonly PlannedCase[];
  readonly inventory: SourceInventory;
  /** Everything of the source as it is now that the goal counts. */
  readonly items: ScreenItems;
};

/**
 * What keeps a met coverage goal from still being reached, or null: every item that the source has
 * now needs a declared case, and that case has to exist, do what it did, and find its controls.
 * It opens no window: that a case still shows what it showed is for the comparison to say.
 */
export function brokenWays({ goal, ways, suite, inventory, items }: WaysInput): string | null {
  const controls = new Set(
    inventory.classes.flatMap((item) => item.controls.map((control) => control.name)),
  );
  const byName = new Map(suite.map((item) => [item.name, item]));
  const faults: string[] = [];
  const declared = new Map(measureNames.map((name) => [name, new Set<string>()]));
  const reached = new Map(measureNames.map((name) => [name, new Set<string>()]));
  for (const [name, { sha256, reaches }] of Object.entries(ways.cases)) {
    const fault = faultOf(name, sha256, byName, controls);
    if (fault !== null) faults.push(`The case ${name} is no way any more: ${fault}.`);
    for (const measure of measureNames) {
      for (const item of reaches[measure] ?? []) {
        declared.get(measure)!.add(item);
        if (fault === null) reached.get(measure)!.add(item);
      }
    }
  }
  const lacking = measureNames.flatMap((measure) => {
    const listed = Object.hasOwn(items, measure) ? items[measure as keyof ScreenItems] : null;
    const due = listed ?? [...declared.get(measure)!];
    const without = due.filter((item) => !reached.get(measure)!.has(item));
    if (isReached(measureOf(goal, measure, due.length, without.length))) return [];
    const count = `${without.length} of ${due.length} ${measure} have no way that reaches them:`;
    return [`  ${count}`, ...firstOf(without).map((line) => `  ${line}`)];
  });
  if (lacking.length === 0) return null;
  const title = `The goal ${goal.name} was met, and this change breaks it: ${goal.title}.`;
  return [title, ...firstOf(faults), ...lacking].join("\n");
}
