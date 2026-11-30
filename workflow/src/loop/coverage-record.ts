import { z } from "zod";
import type { InventorySummary } from "../inventory/inventory-service.js";

const count = z.number().int().nonnegative();
const positive = z.number().int().positive();
const ids = z.array(z.string().min(1));

/** Unexercised bindings no case-file action can prove, in all, per event and per control type (see `targets.json`). */
export const OutOfReachSchema = z.strictObject({
  total: count,
  events: z.array(z.strictObject({ event: z.string().min(1), count: positive })),
  types: z.array(z.strictObject({ type: z.string().min(1), count: positive })),
});
export type OutOfReach = z.infer<typeof OutOfReachSchema>;

/**
 * The targets after the discovery, each in one list. `covered` are the baseline's targets the registry has proved in full for
 * the source, by this discovery or an earlier one. Each other target of the rank is `infeasible` when the rank called it so,
 * else `tried` when it has an attempt, else `feasibleUntried`. `covered` is null for a discovery that did not record them;
 * its covered targets are then among the others.
 */
export const TargetCoverageSchema = z.strictObject({ feasibleUntried: ids, tried: ids, infeasible: ids, covered: ids.nullable() });
export type TargetCoverage = z.infer<typeof TargetCoverageSchema>;

/**
 * The controls, bindings and prompts a discovery's scenarios proved beyond what the thread's captures observed, exercised
 * and proved; `prompts` is absent in a record that did not count them.
 */
export const ProvedSchema = z.strictObject({ controls: count, interactions: count, prompts: count.optional() });

/**
 * A thread's coverage, as `outcome.json` and each iteration of `loop.json` record it: the controls and bindings its own
 * captures observed and exercised (its inventory's counts); the active, reachable and deferred classes (reachable and
 * deferred null for an inventory stored before it counted reachable classes); and, from its discovery, what the scenarios
 * proved beyond them, the bindings out of reach and the targets.
 */
export const CoverageRecordSchema = z.strictObject({
  controls: z.strictObject({ active: count, observed: count }),
  interactions: z.strictObject({ active: count, exercised: count }),
  classes: z.strictObject({ active: count, reachable: count.nullable(), deferred: count.nullable() }),
  /** Null when the thread did not discover, or its discovery read no coverage. */
  proved: ProvedSchema.nullable(),
  /** Null when the thread did not discover, or its discovery did not record them. */
  outOfReach: OutOfReachSchema.nullable(),
  /** Null when the thread did not discover, or its discovery had targets and did not rank them. */
  targets: TargetCoverageSchema.nullable(),
});
export type CoverageRecord = z.infer<typeof CoverageRecordSchema>;

/** What a thread's discovery adds to its coverage. */
export type DiscoveryCoverage = {
  readonly proved: z.infer<typeof ProvedSchema> | null;
  readonly outOfReach: OutOfReach | null;
  readonly targets: TargetCoverage | null;
};

/**
 * The coverage of a thread from its inventory and, when it discovered, its discovery; null for a thread without an
 * inventory, which has nothing to count.
 */
export function coverageRecord(inventory: InventorySummary | null | undefined, discovery: DiscoveryCoverage | null | undefined): CoverageRecord | null {
  if (inventory == null) return null;
  const reachable = inventory.reachableClasses ?? null;
  return {
    controls: { ...inventory.controls },
    interactions: { ...inventory.interactions },
    classes: { active: inventory.activeClasses, reachable, deferred: reachable === null ? null : inventory.classes - inventory.activeClasses - reachable },
    proved: discovery?.proved ?? null,
    outOfReach: discovery?.outOfReach ?? null,
    targets: discovery?.targets ?? null,
  };
}
