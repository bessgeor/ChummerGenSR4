import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { ExecutionCoverageSchema } from "../../../contracts/generated/typescript/parity-execution-coverage.js";
import type { PlannedCase } from "../cases/case-plan.js";
import { SetupError } from "../host/setup-error.js";
import { sha256FileSync, sha256Lines } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import type { CoverageGoal } from "./coverage-goal.js";

/** The methods of the library, as `Parity.ModelReach` lists them when it instruments it. */
export const MethodListSchema = z.object({
  schemaVersion: z.literal(1),
  library: z.string(),
  /** Accessors that only read or write a field, which are left out. */
  fieldAccessors: z.number().int().nonnegative(),
  methods: z.array(
    z.object({
      id: z.number().int().nonnegative(),
      type: z.string(),
      name: z.string(),
      signature: z.string(),
    }),
  ),
});
export type MethodList = z.infer<typeof MethodListSchema>;
type ListedMethod = MethodList["methods"][number];

export function methodName({ type, name, signature }: ListedMethod): string {
  return `${type}.${name}${signature}`;
}

/** A case whose every capture matched the original's in a run of the instrumented app. */
export const MethodRunSchema = z.strictObject({
  case: z.string().min(1),
  runFolder: z.string().min(1),
  /** The numbers of the methods the app ran, which hold for the folder's `methods.json`. */
  methods: z.array(z.number().int().nonnegative()),
});
export type MethodRun = z.infer<typeof MethodRunSchema>;

/** What decides the methods a case runs in one build: its actions and its character. */
export function caseSha256(item: PlannedCase): string {
  return sha256Lines([
    item.name,
    item.mode,
    sha256FileSync(item.fixturePath),
    JSON.stringify(item.actions),
  ]);
}

/** A path segment as the capture runner writes a case's folder. */
const segment = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");

/** The numbers each case's app noted, by the case's folder that its command line names. */
function notes(runFolder: string): Map<string, Set<number>> {
  const found = new Map<string, Set<number>>();
  const folder = join(runFolder, "apps", "candidate", "reach");
  if (!existsSync(folder)) return found;
  for (const file of readdirSync(folder)) {
    const [command = "", ...lines] = readFileSync(join(folder, file), "utf8").split(/\r?\n/);
    // The run's folder can have a folder of that name above it, so the last one counts.
    const name = /.*[\\/]characters[\\/]([^\\/]+)[\\/]/.exec(command)?.[1];
    if (name === undefined) continue;
    const methods = found.get(name) ?? new Set<number>();
    for (const line of lines) if (/^\d+$/.test(line)) methods.add(Number(line));
    found.set(name, methods);
  }
  return found;
}

/**
 * The cases of a run of the instrumented app that ran to their end with every capture like the
 * original's, with the methods they ran. A case that did not says nothing: what its methods did
 * was not compared, or it was not the same. A case whose app noted nothing says nothing either; when
 * none noted anything, the app was not the instrumented one.
 */
export function readMethodRuns(runFolder: string): MethodRun[] {
  const results = readDocument(join(runFolder, "results.json"), CaptureResultsSchema).results;
  const coverage = readDocument(join(runFolder, "coverage.json"), ExecutionCoverageSchema);
  const noted = notes(runFolder);
  const failed = new Set(
    coverage.cases
      .filter((item) =>
        item.sides.some((side) => side.failures.length > 0 || side.startupFailure !== undefined),
      )
      .map((item) => item.case),
  );
  if (noted.size === 0 && failed.size < coverage.cases.length) {
    throw new SetupError(
      `The app noted no methods in ${runFolder}: is its apps/candidate the instrumented app, and ` +
        "may the app write there?",
    );
  }
  return coverage.cases.flatMap((item) => {
    const captures = results.filter((row) => row.case === item.case);
    const methods = noted.get(segment(item.case));
    if (failed.has(item.case) || captures.length === 0 || !captures.every((row) => row.passed))
      return [];
    if (methods === undefined) return [];
    return [
      {
        case: item.case,
        runFolder,
        methods: [...methods].sort((left, right) => left - right),
      },
    ];
  });
}

export type MethodCoverage = {
  readonly total: number;
  readonly uncovered: readonly string[];
  readonly setAside: readonly { readonly reason: string; readonly methods: readonly string[] }[];
};

/** Which of the library's methods the matching cases ran. A method set aside is not counted. */
export function methodCoverage(
  list: MethodList,
  runs: readonly MethodRun[],
  setAside: CoverageGoal["setAside"],
): MethodCoverage {
  const ran = new Set(runs.flatMap((run) => run.methods));
  const patterns = setAside.map((item) => ({ ...item, pattern: new RegExp(item.methods) }));
  const aside = new Map<string, string[]>(setAside.map((item) => [item.reason, []]));
  const uncovered: string[] = [];
  let total = 0;
  for (const method of list.methods) {
    const why = patterns.find((item) => item.pattern.test(method.name));
    if (why !== undefined) {
      aside.get(why.reason)!.push(methodName(method));
      continue;
    }
    total++;
    if (!ran.has(method.id)) uncovered.push(methodName(method));
  }
  return {
    total,
    uncovered: uncovered.sort(),
    setAside: [...aside].map(([reason, methods]) => ({ reason, methods: methods.sort() })),
  };
}
