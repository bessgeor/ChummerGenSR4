import { join } from "node:path";
import { acceptedCommit } from "../widening/widening-service.js";
import type { GoalDependencies, GoalInput } from "./goal-service.js";
import type { GoalFeedback, GoalState } from "./goal-state.js";

/** How many tests of each test project ran, by the project's path. */
export type TestCounts = Readonly<Record<string, number>>;

type TestedSource = {
  readonly label: string;
  /** A worktree whose index holds the source that is tested. */
  readonly source: string;
  /** Where logs and results go. */
  readonly folder: string;
  readonly desktop: boolean;
  /** How many tests each project ran before; fewer now is a failure. */
  readonly before: TestCounts;
};

/**
 * Runs the goal's test projects that need the desktop, or those that do not; the first that fails,
 * lost tests or changed a tracked file is the feedback.
 */
export async function runGoalTests(
  { host, worktrees }: Pick<GoalDependencies, "host" | "worktrees">,
  input: Pick<GoalInput, "goal" | "signal">,
  { label, source, folder, desktop, before }: TestedSource,
): Promise<{ readonly counts: TestCounts } | { readonly failed: GoalFeedback }> {
  const counts: Record<string, number> = {};
  const failed = (...lines: string[]) => ({
    failed: { source: "tests" as const, text: lines.join("\n"), folders: [] },
  });
  for (const { project } of input.goal.goal.acceptance.tests.filter((item) => item.desktop === desktop)) {
    const outcome = await host.test({
      label,
      source,
      project,
      desktop,
      folder,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    const changed = worktrees.unstaged(source);
    if (changed.length > 0)
      return failed(
        `Building or running ${project} changed files of the source: ` +
          `${changed.slice(0, 10).join(", ")}. No build or test may write there.`,
      );
    if (!outcome.passed) {
      const what =
        outcome.stage === "build" ? `${project} does not build:` : `Tests of ${project} fail:`;
      return failed(what, ...outcome.failures);
    }
    const expected = before[project] ?? 0;
    if (outcome.tests < expected)
      return failed(
        `${project} ran ${outcome.tests} tests, and ${expected} before the change. ` +
          "Every test has to stay and to run.",
      );
    counts[project] = outcome.tests;
  }
  return { counts };
}

/**
 * Runs every test project on the accepted source before the thread's first step, so no step is
 * blamed for a test that this machine cannot pass, and later steps cannot lose a test unnoticed.
 */
export async function testBaseline(
  dependencies: Pick<GoalDependencies, "host" | "worktrees">,
  input: GoalInput,
  folder: string,
): Promise<GoalState> {
  const { host, worktrees } = dependencies;
  const source = join(folder, "source");
  host.stopTests(source);
  worktrees.remove(source);
  worktrees.addDetached(source, acceptedCommit(input.accepted));
  try {
    let counts: TestCounts = {};
    for (const desktop of [false, true]) {
      const tested = await runGoalTests(dependencies, input, {
        label: `goal ${desktop ? "window tests" : "tests"} baseline`,
        source,
        folder: join(folder, "tests"),
        desktop,
        before: {},
      });
      if ("failed" in tested) {
        const reason =
          "the app's tests fail before any step, which no step can be judged by: " +
          tested.failed.text.slice(0, 2000);
        return { ...input.goal, status: "unmet", reason };
      }
      counts = { ...counts, ...tested.counts };
    }
    return { ...input.goal, testBaseline: counts, next: "assess" };
  } finally {
    worktrees.remove(source);
  }
}
