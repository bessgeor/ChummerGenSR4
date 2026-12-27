import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GoalFileSchema, goalsFolder, readGoalFile } from "../goal/goal-file.js";
import { sha256Text } from "../steps/fingerprint.js";
import { engineRecords } from "./proofs.js";

/** What GSD Path's phases up to Decide leave behind: what is wanted, and the directions chosen. */
const decided = ["intent/INTENT.md", "research/SYNTHESIS.md"] as const;

/** A checkout may change line ends, and that is no change of the goal. */
const read = (path: string) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

/**
 * The fingerprint of all that a person approves of a goal: its file without the approval itself,
 * the intent and the decisions. `repositoryRoot` holds the goal's file, `project` the engine's
 * records.
 */
export function goalFingerprint(repositoryRoot: string, project: string, name: string): string {
  const file = JSON.parse(read(join(goalsFolder(repositoryRoot), `${name}.json`))) as object;
  const { approved: _, ...goal } = file as { approved?: unknown };
  const records = decided.map((path) => read(join(project, engineRecords, path)));
  return sha256Text(JSON.stringify([goal, ...records]));
}

/** Why a person has to approve the goal before the engine goes on; null while they have. */
export function approvalGap(repositoryRoot: string, project: string, name: string): string | null {
  const { approved } = readGoalFile(repositoryRoot, name, GoalFileSchema);
  if (approved?.fingerprint === undefined)
    return `nobody approved the goal ${name} with its intent and decisions`;
  const missing = decided.find((path) => !existsSync(join(project, engineRecords, path)));
  if (missing !== undefined) return `the goal ${name} has no ${engineRecords}/${missing}`;
  if (goalFingerprint(repositoryRoot, project, name) === approved.fingerprint) return null;
  return `the goal ${name}, its intent or its decisions changed after the approval`;
}
