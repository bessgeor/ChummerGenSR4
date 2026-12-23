import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { withoutPaths } from "../publication/without-paths.js";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";

/** How a loop's process ended that a person did not stop. */
export type LoopFailure = {
  readonly loopId: string;
  /** 2: the loop ended failed; 3: it stopped and can be resumed. */
  readonly exitStatus: number;
  /** The end of what the loop printed. */
  readonly log: readonly string[];
};

export const repairOutcomes = [
  "running",
  /** Its pull request was merged. */
  "merged",
  /** A pull request is open whose CI had not ended. */
  "waiting",
  "not_merged",
  /** The failure has another cause than the code, such as a spent credit. */
  "not_code",
  /** The cause is in code the loop may not change. */
  "out_of_reach",
  "gave_up",
] as const;

const RepairSchema = z.strictObject({
  repairId: z.string().regex(/^self-[A-Za-z0-9-]+$/),
  loopId: z.string().min(1),
  signature: z.string().min(1),
  startedUtc: z.string(),
  endedUtc: z.string().nullable(),
  outcome: z.enum(repairOutcomes),
  reason: z.string().nullable(),
  pullRequest: z.string().nullable(),
  /** The commit that was reviewed and pushed. */
  commit: z.string().nullable(),
});
export type Repair = z.infer<typeof RepairSchema>;
const HistorySchema = z.strictObject({ schemaVersion: z.literal(1), repairs: z.array(RepairSchema) });

const historyPath = (selfFolder: string) => join(selfFolder, "repairs.json");

export function readRepairs(selfFolder: string): Repair[] {
  const path = historyPath(selfFolder);
  return existsSync(path) ? readDocument(path, HistorySchema).repairs : [];
}

/** Adds a repair, or replaces the one with its ID. */
export function recordRepair(selfFolder: string, repair: Repair): void {
  const others = readRepairs(selfFolder).filter((item) => item.repairId !== repair.repairId);
  writeDocument(historyPath(selfFolder), HistorySchema.parse({ schemaVersion: 1, repairs: [...others, repair] }));
}

/** A line without what differs each time: paths, IDs, times and numbers. */
const general = (line: string) =>
  withoutPaths(line)
    .replace(/\b[a-z]+-\d{8}T\d{6}Z-[0-9a-f]+\b/g, "<id>")
    .replace(/\b[0-9a-f]{7,}\b/gi, "<id>")
    .replace(/\d+/g, "#")
    .trim();

/** What names a failure when it comes again: its last lines that speak of an error, and the first place in the code. */
export function signatureOf(failure: LoopFailure): string {
  const lines = failure.log.filter((line) => !/^Loop \S+ (?:stopped; it stays running|failed after)/.test(line));
  const errors = lines.filter((line) => /error|fail|status 2/i.test(line) && !/^\s+at /.test(line));
  const inCode = (line: string | undefined) => line !== undefined && /^\s+at .*workflow[\\/]src[\\/]/.test(line);
  const place = lines.filter((line, index) => inCode(line) && !inCode(lines[index - 1])).at(-1);
  const found = [String(failure.exitStatus), ...errors.slice(-3).map(general), general(/[\w-]+\.ts/.exec(place ?? "")?.[0] ?? "")];
  return sha256Text(found.join("\n")).slice(0, 16);
}

/** How often the loop repairs itself in a day, and for one failure: once more when its repair did not end it. */
export const repairsPerDay = 3;
export const repairsPerFailure = 2;

/** Why no repair of the failure is started, or null. */
export function heldBack(repairs: readonly Repair[], signature: string, now: Date): string | null {
  const same = repairs.filter((repair) => repair.signature === signature);
  const last = same.at(-1);
  if (last !== undefined && last.outcome !== "merged") {
    return `the same failure was looked at before (${last.repairId}: ${last.outcome}${last.reason === null ? "" : `, ${last.reason}`})`;
  }
  if (same.length >= repairsPerFailure) return `the same failure came back after ${same.length} repairs`;
  const recent = repairs.filter((repair) => now.getTime() - Date.parse(repair.startedUtc) < 86_400_000);
  return recent.length >= repairsPerDay ? `${recent.length} repairs were started within a day` : null;
}
