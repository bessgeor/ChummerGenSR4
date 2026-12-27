import { join } from "node:path";
import { z } from "zod";
import { adapter } from "../adapter.js";
import type { GoalDependencies, GoalInput } from "./goal-service.js";

/** The list of `Parity.MethodChanges`. */
export const MethodChangesSchema = z.strictObject({
  schemaVersion: z.literal(1),
  methods: z.array(
    z.strictObject({
      file: z.string().min(1),
      /** Its name as `methodName` writes it. */
      method: z.string().min(1),
      isNew: z.boolean(),
      isWindow: z.boolean(),
    }),
  ),
});
export type ChangedMethod = z.infer<typeof MethodChangesSchema>["methods"][number];

/** At most this many methods without a test are shown to the developer. */
const shownMethods = 60;

/**
 * The methods a change has to have a fast test for: all it adds or changes in the goal's library,
 * and in the app those that have nothing to do with windows. The comparison of screens is there for
 * the others.
 */
export function methodsToTest(changed: readonly ChangedMethod[], library: string): ChangedMethod[] {
  return changed.filter((item) => item.file === library || !item.isWindow);
}

export type TestedChange = {
  readonly label: string;
  /** The change's source, whose test projects that need no desktop are built. */
  readonly source: string;
  /** The folders of the app built before the change and with it. */
  readonly before: string;
  readonly after: string;
  /** Where the list of changed methods goes. */
  readonly output: string;
};

/**
 * What a change adds or changes without a test that runs it, as the developer reads it; null when
 * there is nothing. Only tests without a window count, so what a goal relies on stays quick to check.
 */
export async function untestedMethods(
  { host }: Pick<GoalDependencies, "host">,
  input: Pick<GoalInput, "goal" | "signal">,
  { label, source, before, after, output }: TestedChange,
): Promise<string | null> {
  const signal = input.signal === undefined ? {} : { signal: input.signal };
  const { goal } = input.goal;
  const library = goal.measure.assembly;
  const files = [library, adapter.executable];
  const changed = await host.changedMethods({
    label: `${label} changed methods`,
    before,
    after,
    files,
    output,
    ...signal,
  });
  const due = methodsToTest(changed, library);
  const reached = new Set<string>();
  // The tests compile files of the app into their own program, so that has the app's methods.
  const places = [
    ...(due.some((item) => item.file === library) ? [library] : []),
    ...(due.some((item) => item.file !== library) ? [null] : []),
  ];
  for (const { project } of goal.acceptance.tests.filter((item) => !item.desktop)) {
    for (const place of places) {
      const methods = await host.reached({
        label: `${label} tested methods`,
        source,
        project,
        library,
        instrumented: place,
        folder: join(source, ".."),
        ...signal,
      });
      for (const method of methods) reached.add(method);
    }
  }
  const missing = due.filter((item) => !reached.has(item.method));
  if (missing.length === 0) return null;
  const more = missing.length > shownMethods ? [`and ${missing.length - shownMethods} more`] : [];
  return [
    "No test without a window runs these methods, which the change adds or changes. Add tests that " +
      "run them and check what they do, in a project that needs no desktop. A test project can " +
      "compile a file of the app that has nothing to do with windows:",
    ...missing.slice(0, shownMethods).map((item) => `- ${item.file}: ${item.method}`),
    ...more,
  ].join("\n");
}
