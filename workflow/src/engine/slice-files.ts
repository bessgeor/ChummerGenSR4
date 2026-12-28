import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SourceGoal } from "../goal/goal-file.js";
import { taskErrors } from "../goal/goal-schemas.js";
import { sentenceId } from "../goal/goal-task.js";
import { maximumSliceTasks } from "../goal/slice-prompts.js";
import { readTask, readTasks, reviewDepth, successCriteria } from "./engine-files.js";
import { engineRecords, taskCheck, wholeCheck } from "./proofs.js";

export const planFile = `${engineRecords}/plan/PLAN.md`;
const taskPath = new RegExp(`^${engineRecords}/tasks/T\\d{3}-[\\w.-]+\\.md$`);
/** Whether the planner writes the file; everything else in the records has another author. */
export const isPlanned = (path: string) => path === planFile || taskPath.test(path);

/** Files by path from the project's folder, with / between folders. */
export type EngineRecords = Readonly<Record<string, string>>;

/** The engine's records as they lie in the project, committed or not. */
export function readRecords(project: string): EngineRecords {
  const names = readdirSync(join(project, engineRecords), { recursive: true, withFileTypes: true });
  return Object.fromEntries(
    names
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [
        path.slice(project.length + 1).replaceAll("\\", "/"),
        readFileSync(path, "utf8"),
      ]),
  );
}

/** The harness's own checks in the place of the planner's: a plan cannot leave one out. */
function withChecks(path: string, text: string): string {
  if (path === planFile)
    return text.replace(/^Project verify:.*$/m, () => `Project verify: \`${wholeCheck}\``);
  const check = taskCheck(readTask(path, text).files);
  const block = /(^## Verify[ \t]*\r?\n[\s\S]*?```\w*[ \t]*\r?\n)[\s\S]*?(```)/m;
  if (!block.test(text)) throw new Error(`${path} has no command under Verify.`);
  return text.replace(block, (_, before: string, after: string) => `${before}${check}\n${after}`);
}

/**
 * Puts a planner's plan and tasks into the project in the place of those that lie there, with the
 * harness's checks. Nothing else that the planner changed is taken. Returns what cannot be read.
 */
export function takePlan(project: string, planned: EngineRecords): string[] {
  for (const path of Object.keys(readRecords(project)))
    if (isPlanned(path)) rmSync(join(project, path));
  const problems: string[] = [];
  for (const [path, text] of Object.entries(planned)) {
    if (!isPlanned(path)) continue;
    let taken = text;
    try {
      taken = withChecks(path, text);
    } catch (error) {
      problems.push(`${path}: ${(error as Error).message}`);
    }
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), taken);
  }
  if (planned[planFile] === undefined) problems.push(`${planFile} is missing`);
  if (!Object.keys(planned).some((path) => taskPath.test(path)))
    problems.push(`there is no task file ${engineRecords}/tasks/T###-slug.md`);
  return problems;
}

/** What the harness demands of a slice besides GSD Path's own check, for tasks it can read. */
export function sliceErrors(project: string, goal: SourceGoal, cases: readonly string[]): string[] {
  const tasks = readTasks(project);
  const criteria = successCriteria(project).map((_, index) => sentenceId(index));
  const errors = tasks.flatMap(({ id, plan }) =>
    taskErrors(plan, goal, cases, criteria).map((error) => `${id}: ${error}`),
  );
  if (tasks.length > maximumSliceTasks)
    errors.push(`the slice has ${tasks.length} tasks, more than ${maximumSliceTasks}`);
  if (tasks.every(({ plan }) => plan.preparatory))
    errors.push("every task is preparatory, so the slice lowers no use");
  for (const wave of new Set(tasks.map((task) => task.wave))) {
    const depth = reviewDepth(project, wave);
    if (depth !== "full" && depth !== "verify-only")
      errors.push(`wave ${wave}: its review depth is ${depth}, not full or verify-only`);
  }
  return errors;
}
