import { join } from "node:path";
import { z } from "zod";
import { adapter } from "../adapter.js";
import { matcher } from "../coverage/coverage-goal.js";
import type { SourceGoal } from "./goal-file.js";
import type { GoalHost } from "./goal-host.js";

/** The list of `Parity.MethodList`. */
export const ListedMethodsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  methods: z.array(
    z.strictObject({
      file: z.string().min(1),
      /** Its name as `methodName` writes it. */
      method: z.string().min(1),
      isWindow: z.boolean(),
    }),
  ),
});
export type ListedMethod = z.infer<typeof ListedMethodsSchema>["methods"][number];

/** What the tests that need no desktop run of the code that a goal keeps by them. */
export type QuickTests = {
  readonly methods: number;
  /** Those that no such test runs, as `<file>: <method>`. */
  readonly untested: readonly string[];
};

export type QuickTestsRequest = {
  readonly label: string;
  /** A source tree in which `test` has built the goal's projects that need no desktop. */
  readonly source: string;
  /** The app that was built from it. */
  readonly app: string;
  /** Where lists go. */
  readonly folder: string;
  readonly signal?: AbortSignal;
};

/** The goal's projects whose tests need no desktop. */
export function quickProjects(goal: SourceGoal): string[] {
  return goal.acceptance.tests.filter((item) => !item.desktop).map((item) => item.project);
}

/**
 * What quick tests run of the goal's library and, of the app, the methods that have nothing to do
 * with windows: the goal lets code move there. Null when the goal is not kept by such tests.
 */
export async function measureQuickTests(
  host: Pick<GoalHost, "methods" | "reached">,
  goal: SourceGoal,
  { label, source, app, folder, signal }: QuickTestsRequest,
): Promise<QuickTests | null> {
  const rule = goal.quickTests;
  if (rule === undefined) return null;
  const library = goal.measure.assembly;
  const stop = signal === undefined ? {} : { signal };
  const listed = await host.methods({
    label: `${label} methods`,
    files: [library, adapter.executable].map((file) => join(app, file)),
    output: join(folder, "listed-methods.json"),
    ...stop,
  });
  const left = rule.exceptions.map((item) => matcher(item.methods));
  const counted = listed.filter(
    (item) =>
      (item.file === library || !item.isWindow) && !left.some((isLeft) => isLeft(item.method)),
  );
  const reached = new Set<string>();
  for (const project of quickProjects(goal)) {
    // The tests compile files of the app into their own program, so that has the app's methods.
    for (const instrumented of [library, null]) {
      const request = { label: `${label} tested methods`, source, project, library, folder };
      for (const method of await host.reached({ ...request, instrumented, ...stop }))
        reached.add(method);
    }
  }
  const untested = counted.filter((item) => !reached.has(item.method));
  return {
    methods: counted.length,
    untested: untested.map((item) => `${item.file}: ${item.method}`).sort(),
  };
}

const percent = ({ methods, untested }: QuickTests) =>
  methods === 0 ? 100 : (100 * (methods - untested.length)) / methods;

/** Whether the quick tests run as much as the goal asks for; so they do when it asks for none. */
export function areEnough(goal: SourceGoal, tests: QuickTests | null | undefined): boolean {
  if (goal.quickTests === undefined) return true;
  return tests != null && percent(tests) >= goal.quickTests.atLeast;
}

export function describeQuickTests(goal: SourceGoal, tests: QuickTests): string {
  const ran = tests.methods - tests.untested.length;
  // Rounded down, so that nothing looks reached that is not.
  const share = Math.floor(percent(tests) * 10) / 10;
  return (
    `quick tests run ${ran} of ${tests.methods} methods (${share} %, ` +
    `${goal.quickTests?.atLeast ?? 0} % needed)`
  );
}

/** Why a change that is there for quick tests does not count as progress, or null when it does. */
export function noMoreTested(
  before: QuickTests | null | undefined,
  after: QuickTests | null,
): string | null {
  if (before == null || after === null) return null;
  if (after.untested.length < before.untested.length) return null;
  return [
    `No quick test runs ${after.untested.length} methods, and ${before.untested.length} before ` +
      "the change. The step is there to lower that:",
    ...untestedLines(after),
  ].join("\n");
}

/** At most this many methods are named to an agent or in a message. */
const shown = 100;

export function untestedLines({ untested }: QuickTests): string[] {
  return [
    ...untested.slice(0, shown).map((item) => `  ${item}`),
    ...(untested.length > shown ? [`  and ${untested.length - shown} more`] : []),
  ];
}
