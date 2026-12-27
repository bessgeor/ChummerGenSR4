import type { Worktrees } from "../git/worktrees.js";
import type { Patch } from "../repair/patch.js";
import { inAreas, type SourceGoal } from "./goal-file.js";

/** A step may change this many times its planned size before it is refused. */
export const sizeTolerance = 2;

const allowedFiles = /\.(cs|csproj|resx|config|manifest)$/i;

/**
 * How many tests the app's test projects have: facts, theories with their rows, and those that
 * are skipped.
 */
export type TestCount = { readonly tests: number; readonly rows: number; readonly skipped: number };

export function countTests(sources: readonly string[]): TestCount {
  const count = (pattern: RegExp) =>
    sources.reduce((sum, text) => sum + (text.match(pattern)?.length ?? 0), 0);
  return {
    tests: count(/\[\s*(?:Fact|Theory)\b/g),
    rows: count(/\[\s*(?:InlineData|MemberData|ClassData)\b/g),
    skipped: count(/\bSkip(?:When|Unless|Exceptions)?\s*=|\bAssert\.Skip/g),
  };
}

/** The tests of a commit, in the folders of the goal's test projects. */
export function testsOf(worktrees: Worktrees, commit: string, goal: SourceGoal): TestCount {
  const folders = goal.acceptance.tests.map((test) => test.project.replace(/[^/]*$/, ""));
  const files = [...worktrees.blobs(commit)].filter(
    ([path]) => path.endsWith(".cs") && folders.some((folder) => path.startsWith(folder)),
  );
  return countTests(files.map(([, blob]) => worktrees.read(blob).toString("utf8")));
}

/** The lines a patch adds that hold one of the machine's folders, in any way to write a path. */
export function privateLines(patchText: string, folders: readonly string[]): string[] {
  const plain = (text: string) => text.replace(/[\\/]+/g, "/").toLowerCase();
  const names = folders
    .map((folder) => plain(folder).replace(/\/$/, ""))
    .filter((n) => n.length > 3);
  return patchText
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .filter((line) => names.some((name) => plain(line).includes(name)));
}

/** Every rule a step's change breaks; empty when it may be built. */
export function guardStep(
  patch: Patch,
  goal: SourceGoal,
  sizeLimit: number,
  before: TestCount,
  after: TestCount,
): string[] {
  const broken: string[] = [];
  if (patch.files.length === 0) broken.push("the change is empty");
  for (const path of patch.others) broken.push(`${path} is neither a file nor a folder`);
  for (const file of patch.files) {
    if (!inAreas(goal.areas, file.path))
      broken.push(`${file.path} is outside ${goal.areas.join(", ")}`);
    else if (!allowedFiles.test(file.path))
      broken.push(`${file.path} is no source file of the app`);
    if (file.binary) broken.push(`${file.path} holds a NUL byte`);
  }
  const lines = patch.added + patch.removed;
  if (lines > sizeLimit * sizeTolerance) {
    broken.push(
      `${lines} lines changed, more than ${sizeTolerance} times the ${sizeLimit} the task ` +
        "should need",
    );
  }
  if (after.tests < before.tests || after.rows < before.rows) {
    broken.push(
      `the tests shrank from ${before.tests} with ${before.rows} data rows ` +
        `to ${after.tests} with ${after.rows}`,
    );
  }
  if (after.skipped > before.skipped) broken.push("a test is skipped that was not before");
  return broken;
}
