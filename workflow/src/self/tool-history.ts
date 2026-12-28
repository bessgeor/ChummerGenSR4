import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { RevisionSchema } from "./ability-history.js";

export const toolOutcomes = [
  "running",
  /** Approved, but not opened yet. */
  "waiting",
  /** Its pull request is open and waits for somebody else to merge or close it. */
  "proposed",
  "merged",
  "not_merged",
  /** The present code already does what the finding asks for. */
  "solved",
  /** It needs a file that no change of the loop may touch. */
  "out_of_reach",
  "gave_up",
  /** The machine, git or an interruption ended it; this says nothing about the tool. */
  "blocked",
] as const;

const ToolSchema = z.strictObject({
  toolId: z.string().regex(/^tool-[A-Za-z0-9-]+$/),
  loopId: z.string().min(1),
  /** The finding it is for: the retro that made it, and its title there. */
  retroId: z.string().min(1),
  finding: z.string().min(1),
  /** Other findings that name the same problem, which it answers, too. */
  also: z
    .array(z.strictObject({ retroId: z.string().min(1), finding: z.string().min(1) }))
    .optional(),
  /** The goal whose work the finding is about, and which the tool is a part of. */
  goal: z.string().min(1),
  startedUtc: z.string(),
  endedUtc: z.string().nullable(),
  /** Empty until it was planned. */
  title: z.string(),
  outcome: z.enum(toolOutcomes),
  reason: z.string().nullable(),
  pullRequest: z.string().nullable(),
  commit: z.string().nullable(),
  /** Those of its open pull request. */
  revisions: z.array(RevisionSchema).optional(),
});
/** What the loop made, or tried to, for a finding of kind tooling debt. */
export type Tool = z.infer<typeof ToolSchema>;

const HistorySchema = z.strictObject({
  schemaVersion: z.literal(1),
  tools: z.array(ToolSchema),
});

const historyPath = (selfFolder: string) => join(selfFolder, "tools.json");

export function readTools(selfFolder: string): Tool[] {
  const path = historyPath(selfFolder);
  return existsSync(path) ? readDocument(path, HistorySchema).tools : [];
}

/** Adds a tool, or replaces the one with its ID. */
export function recordTool(selfFolder: string, tool: Tool): void {
  const others = readTools(selfFolder).filter((item) => item.toolId !== tool.toolId);
  const history = HistorySchema.parse({ schemaVersion: 1, tools: [...others, tool] });
  writeDocument(historyPath(selfFolder), history);
}

/** Whether a tool was built for this finding itself, not only for one of the same problem. */
export const isBuiltFor = (tool: Tool, retroId: string, finding: string): boolean =>
  tool.retroId === retroId && tool.finding === finding;

/** What was tried for a finding, the oldest first, also as one of several. */
export const toolsFor = (tools: readonly Tool[], retroId: string, finding: string): Tool[] =>
  tools.filter(
    (tool) =>
      isBuiltFor(tool, retroId, finding) ||
      tool.also?.some((other) => other.retroId === retroId && other.finding === finding),
  );
