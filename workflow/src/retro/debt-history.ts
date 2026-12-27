import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { readRetros, retroFolder } from "./retro-history.js";
import type { RetroDocument } from "./retro-schemas.js";

const DebtItemSchema = z.strictObject({
  title: z.string(),
  /** The folder of its change in `openspec/changes/`. */
  change: z.string(),
  /** Whether a person merged it; null until its pull request was merged or closed. */
  approved: z.boolean().nullable(),
});

/** `debt.json` beside `retro.json`: what became of the tooling debt a retro found. */
const DebtSchema = z.strictObject({
  schemaVersion: z.literal(1),
  retroId: z.string(),
  /** `withheld`: no item could be published. */
  outcome: z.enum(["proposed", "merged", "not_merged", "withheld"]),
  reason: z.string().nullable(),
  pullRequest: z.string().nullable(),
  endedUtc: z.string().nullable(),
  items: z.array(DebtItemSchema),
  /** The titles of the items that stay on the machine. */
  withheld: z.array(z.string()),
});
export type Debt = z.infer<typeof DebtSchema>;

const debtPath = (paths: WorkflowPaths, retroId: string): string =>
  join(retroFolder(paths, retroId), "debt.json");

export function writeDebt(paths: WorkflowPaths, debt: Debt): void {
  writeDocument(debtPath(paths, debt.retroId), DebtSchema.parse(debt));
}

/** What became of a retro's debt; null while nothing was published of it. */
export function readDebt(paths: WorkflowPaths, retroId: string): Debt | null {
  const path = debtPath(paths, retroId);
  return existsSync(path) ? readDocument(path, DebtSchema) : null;
}

export const debtOf = ({ answer }: RetroDocument) =>
  answer.findings.filter((finding) => finding.exit === "tooling-debt");

/** The retros that found tooling debt, the oldest first, each with what became of it. */
export const readDebts = (paths: WorkflowPaths) =>
  readRetros(paths)
    .filter((retro) => !retro.trial && debtOf(retro).length > 0)
    .map((retro) => ({ retro, debt: readDebt(paths, retro.retroId) }));

/** What a person decided about a retro's debt, as a later retro reads it; null without debt. */
export function decisionOf(paths: WorkflowPaths, retro: RetroDocument): object | null {
  if (retro.trial || debtOf(retro).length === 0) return null;
  const debt = readDebt(paths, retro.retroId);
  if (debt === null || debt.outcome === "proposed") return { decision: "none yet" };
  if (debt.outcome === "withheld") return { decision: "none", reason: debt.reason };
  const titles = (approved: boolean) =>
    debt.items.filter((item) => item.approved === approved).map(({ title }) => title);
  return { approved: titles(true), refused: titles(false), reason: debt.reason };
}
