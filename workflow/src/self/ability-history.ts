import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";

/** What this reads of a thread's `coverage.json`: the items the goal counts that no case can reach, with why. */
const ReportSchema = z.looseObject({
  met: z.boolean(),
  outOfReach: z.record(z.string(), z.array(z.looseObject({ reason: z.string(), items: z.array(z.string()) }))).nullish(),
});

/** What the cases of a thread could not reach, whatever they do. */
export type Gap = {
  readonly thread: string;
  /** The thread's `coverage.json`. */
  readonly path: string;
  readonly items: readonly string[];
  /** The same while the same items are out of reach. */
  readonly signature: string;
};

/** The gap of a finished thread; null when its goal is met, it measured nothing, or cases can reach all that is left. */
export function readGap(threadFolder: string, thread: string): Gap | null {
  const path = join(threadFolder, "coverage.json");
  if (!existsSync(path)) return null;
  const report = readDocument(path, ReportSchema);
  const items = [...new Set(Object.values(report.outOfReach ?? {}).flatMap((groups) => groups.flatMap((group) => group.items)))].sort();
  return report.met || items.length === 0 ? null : { thread, path, items, signature: sha256Text(items.join("\n")).slice(0, 16) };
}

export const abilityOutcomes = [
  "running",
  /** Approved, but not opened yet. */
  "waiting",
  /** Its pull request is open and waits for somebody else to merge or close it. */
  "proposed",
  "merged",
  "not_merged",
  /** The cases can reach what is left with what they have. */
  "enough",
  /** Something only a person knows is missing. */
  "needs_person",
  "gave_up",
  /** The machine, the checkout, a usage limit or an interruption ended it; this says nothing about the ability. */
  "blocked",
] as const;

/** A revision of an open proposal: for which of its commits, with which remarks under it, and what became of it. */
export const RevisionSchema = z.strictObject({
  commit: z.string(),
  /** The IDs of the remarks its job was given or that were answered before. */
  remarks: z.array(z.string()),
  startedUtc: z.string(),
  /** Its commit once it is made; it is pushed after that. */
  made: z.string().nullable(),
  /** `nothing`: no change answered the objection, so the proposal stays as it is. */
  outcome: z.enum(["running", "pushed", "nothing", "blocked"]),
  reason: z.string().nullable(),
  /** What its rounds left open, for a revision that goes on from it. */
  open: z.string().optional(),
  /** The trial its job gave last. */
  trial: z.string().optional(),
});
export type Revision = z.infer<typeof RevisionSchema>;

const AbilitySchema = z.strictObject({
  abilityId: z.string().regex(/^ability-[A-Za-z0-9-]+$/),
  loopId: z.string().min(1),
  thread: z.string().min(1),
  signature: z.string().min(1),
  startedUtc: z.string(),
  endedUtc: z.string().nullable(),
  /** Empty until it was planned. */
  title: z.string(),
  outcome: z.enum(abilityOutcomes),
  reason: z.string().nullable(),
  pullRequest: z.string().nullable(),
  commit: z.string().nullable(),
  revisions: z.array(RevisionSchema).optional(),
});
export type Ability = z.infer<typeof AbilitySchema>;
const HistorySchema = z.strictObject({ schemaVersion: z.literal(1), abilities: z.array(AbilitySchema) });

const historyPath = (selfFolder: string) => join(selfFolder, "abilities.json");

export function readAbilities(selfFolder: string): Ability[] {
  const path = historyPath(selfFolder);
  return existsSync(path) ? readDocument(path, HistorySchema).abilities : [];
}

/** Adds an ability, or replaces the one with its ID. */
export function recordAbility(selfFolder: string, ability: Ability): void {
  const others = readAbilities(selfFolder).filter((item) => item.abilityId !== ability.abilityId);
  writeDocument(historyPath(selfFolder), HistorySchema.parse({ schemaVersion: 1, abilities: [...others, ability] }));
}

/** Applies only while the subscription has little room (see `subscription-use.ts`). */
export const abilitiesPerDay = 3;
/** How often within a day the machine, a job or git may end a planned try before the next waits; this always applies. */
export const blockedTriesPerDay = 3;
/** How often the same gap is worked on within a week. */
export const triesPerGap = 3;

const day = 86_400_000;
/** What was planned has cost a try, whatever kept it from its end; before that nothing was learned. */
const isTry = (item: Ability) => item.title !== "" || (item.outcome !== "blocked" && item.outcome !== "running");

/**
 * Why no ability is worked on for the gap now, or null. One try follows a thread, so that the loop does its other work in
 * between; with nothing else to do (`isIdle`) the next try follows at once. `isLimited` is asked once a day's tries are used up.
 */
export function notDue(history: readonly Ability[], gap: Gap, now: Date, isIdle: boolean, isLimited: () => boolean): string | null {
  const since = (milliseconds: number) => history.filter((item) => now.getTime() - Date.parse(item.startedUtc) < milliseconds);
  const open = history.find((item) => item.outcome === "proposed" || item.outcome === "waiting");
  if (open !== undefined) return `the ability ${open.abilityId} is ${open.outcome}`;
  const ofThread = history.filter((item) => item.thread === gap.thread);
  if (isIdle ? ofThread.some((item) => item.outcome === "blocked" || item.outcome === "merged") : ofThread.length > 0) return `thread ${gap.thread}'s coverage was looked at`;
  const same = since(7 * day).filter((item) => item.signature === gap.signature && isTry(item));
  const enough = same.find((item) => item.outcome === "enough");
  if (enough !== undefined) return `the cases can reach what is left: ${enough.reason ?? enough.abilityId}`;
  if (same.length >= triesPerGap) return `${same.length} tries within a week did not change what is out of reach`;
  const recent = since(day).filter(isTry);
  const blocked = recent.filter((item) => item.outcome === "blocked");
  if (blocked.length >= blockedTriesPerDay) return `${blocked.length} abilities were cut short within a day`;
  return recent.length >= abilitiesPerDay && isLimited() ? `${recent.length} abilities were worked on within a day` : null;
}
