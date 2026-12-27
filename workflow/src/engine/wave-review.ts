import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { GoalFeedback } from "../goal/goal-state.js";
import type { EngineTask } from "./engine-files.js";
import { engineRecords } from "./proofs.js";

export type ReviewDepth = "full" | "verify-only";

export type ReviewedWave = {
  readonly wave: number;
  /** How often the wave was reviewed, this time included. */
  readonly cycle: number;
  /** `full` when the reviewer read the combined change, `verify-only` when only checks ran. */
  readonly depth: ReviewDepth;
  readonly tasks: readonly EngineTask[];
  readonly criteria: readonly string[];
  /** Why the harness refuses the wave; null when all its checks passed. */
  readonly problem: GoalFeedback | null;
};

const longestText = 6000;

/** One line that GSD Path's gate takes: it reads a word in angle brackets as an unfilled gap. */
function inLine(text: string): string {
  const line = text.trim().replace(/\s+/g, " ").replaceAll("<", "‹").replaceAll(">", "›");
  return line.length > longestText ? `${line.slice(0, longestText)} …` : line;
}

const criterionNumber = (id: string) => Number(id.slice(2));

/** The tasks that the refusal is laid to: those with a file that it names, or else all. */
function blamed({ tasks, problem }: ReviewedWave): readonly EngineTask[] {
  if (problem === null) return [];
  const text = problem.text.replaceAll("\\", "/");
  const named = tasks.filter((task) => task.files.some((path) => text.includes(path)));
  return named.length > 0 ? named : tasks;
}

/**
 * GSD Path's review file of a wave, from the harness's verdict: each task was reviewed before it
 * was taken in, and their combined result went through every check, and the review if it is due. A
 * refusal that is laid to several tasks fails the success criteria they serve, since GSD Path then
 * writes one repair task that may change the files of all of them.
 */
export function waveReview(reviewed: ReviewedWave): string {
  const { wave, cycle, tasks, criteria, problem } = reviewed;
  const found = problem === null ? "" : inLine(`${problem.source}: ${problem.text}`);
  const guilty = blamed(reviewed);
  const served = [...new Set(tasks.flatMap((task) => task.serves))]
    .filter((id) => criteria[criterionNumber(id) - 1] !== undefined)
    .sort((a, b) => criterionNumber(a) - criterionNumber(b));
  const failed = new Set(guilty.length < 2 ? [] : guilty.flatMap((task) => task.serves));
  const failing = guilty.filter((task) => !task.serves.some((id) => failed.has(id)));

  const refusal = (criterion: string) => [
    `- ❌ ${criterion} — found: the combined result of the wave does not pass; ${found}`,
    "  fix: change what the refusal names, in the listed files only",
  ];
  const taskBlock = (task: EngineTask) => {
    const fails = failing.includes(task);
    const claims = [
      ...task.acceptance.map((_, index) => `${task.id}/AC${index + 1}`),
      ...task.interface.map((_, index) => `${task.id}/IF${index + 1}`),
    ];
    const evidence = "the harness checked and reviewed the task before it was taken in";
    return [
      `## ${task.id} — ${task.title}: ${fails ? "fail" : "pass"}`,
      "",
      ...(fails ? refusal(task.acceptance[0]!) : []),
      ...claims.slice(fails ? 1 : 0).map((claim) => `- ✅ ${claim} — ${evidence}`),
      "",
      "Warnings (non-blocking):",
      "- none",
      "",
      "Contract violations (blocking):",
      "- none",
      "",
    ];
  };
  const criterionBlock = (id: string) => {
    const criterion = criteria[criterionNumber(id) - 1]!;
    const fails = failed.has(id);
    return [
      `### ${id} — ${criterion}: ${fails ? "fail" : "pass"}`,
      ...(fails
        ? refusal(criterion)
        : ["- ✅ no check of the combined result speaks against the tasks that serve it"]),
      "",
    ];
  };
  const names = guilty.map((task) => task.id).join(", ");
  return [
    `# Review — wave ${wave}, cycle ${cycle}`,
    "",
    `Wave verdict: ${problem === null ? "pass" : "blocked"}`,
    `Cycle: ${cycle}`,
    `Depth: ${reviewed.depth}`,
    `Tasks reviewed: ${tasks.length}`,
    "",
    ...tasks.flatMap(taskBlock),
    ...(served.length === 0 ? [] : ["## Intent coverage", "", ...served.flatMap(criterionBlock)]),
    ...(cycle === 1
      ? []
      : [
          "## Fixed since last cycle",
          "",
          problem === null
            ? "- What the last cycle refused — confirmed fixed: all checks of the harness pass"
            : "- What the last cycle refused — not confirmed: the checks still fail",
          "",
        ]),
    "## Summary for orchestrator",
    "",
    `- blocked findings: ${problem === null ? "none" : names}`,
    "- repeat offenders: none",
    "- warnings worth a human eye: none",
    "",
  ].join("\n");
}

/** The review's name among the kept ones. It counts only for the commit that was checked. */
export const reviewFile = (commit: string, wave: number, cycle: number) =>
  `${commit}-wave-${wave}.cycle${cycle}.md`;

/** Writes the review into the project, as GSD Path wants it from whoever runs its build. */
export function writeReview(project: string, reviewed: ReviewedWave): void {
  const folder = join(project, engineRecords, "review");
  mkdirSync(folder, { recursive: true });
  const { wave, cycle } = reviewed;
  writeFileSync(join(folder, `wave-${wave}.cycle${cycle}.md`), waveReview(reviewed));
}

/** Keeps the review of a wave, for the command that GSD Path starts as its reviewer. */
export function keepReview(folder: string, commit: string, reviewed: ReviewedWave): void {
  mkdirSync(folder, { recursive: true });
  const { wave, cycle } = reviewed;
  writeFileSync(join(folder, reviewFile(commit, wave, cycle)), waveReview(reviewed));
}

const script = fileURLToPath(new URL("./review-command.ts", import.meta.url));

/** The command that GSD Path starts as the reviewer of a wave. */
export const reviewCommand = (folder: string): string =>
  [process.execPath, "--import", import.meta.resolve("tsx"), script, folder]
    .map((part) => `"${part}"`)
    .join(" ");
