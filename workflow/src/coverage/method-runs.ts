import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { ExecutionCoverageSchema } from "../../../contracts/generated/typescript/parity-execution-coverage.js";
import type { PlannedCase } from "../cases/case-plan.js";
import { SetupError } from "../host/setup-error.js";
import { sha256FileSync, sha256Lines } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { Exceptions } from "./coverage-goal.js";
import type { CoverageMeasure } from "./coverage-measure.js";

/** The methods of a library or an app, as `Parity.ModelReach` lists them when it instruments it. */
export const MethodListSchema = z.object({
  schemaVersion: z.literal(2),
  library: z.string(),
  methods: z.array(
    z.object({
      id: z.number().int().nonnegative(),
      type: z.string(),
      name: z.string(),
      signature: z.string(),
      /** Whether it only reads or writes a field: a property's getter or setter without a rule. */
      accessor: z.boolean(),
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

type Methods = {
  readonly total: number;
  /** Each method that ran, with a case that ran it. */
  readonly coveredBy: ReadonlyMap<string, string>;
  readonly uncovered: readonly string[];
};

export type MethodCoverage = {
  /** The methods and accessors with code of their own. */
  readonly methods: Methods;
  /** The accessors that only read or write a field, such as a value a page shows. */
  readonly properties: Methods;
  readonly exceptions: { readonly methods: Exceptions; readonly properties: Exceptions };
};

/** The names of a list's methods and properties that the goal does not leave out. */
export function countedNames(
  list: MethodList,
  goal: Pick<CoverageMeasure, "exceptions">,
): { readonly methods: string[]; readonly properties: string[] } {
  const { methods, properties } = methodCoverage(list, [], goal);
  return { methods: [...methods.uncovered], properties: [...properties.uncovered] };
}

/** Which of the library's methods the matching cases ran. An exception of the goal is not counted. */
export function methodCoverage(
  list: MethodList,
  runs: readonly MethodRun[],
  goal: Pick<CoverageMeasure, "exceptions">,
): MethodCoverage {
  const ran = new Map(
    [...runs].reverse().flatMap((run) => run.methods.map((id) => [id, run.case] as const)),
  );
  const exceptions = {
    methods: new Exceptions(goal, "methods"),
    properties: new Exceptions(goal, "properties"),
  };
  const counted = (measure: "methods" | "properties", accessor: boolean): Methods => {
    const due = list.methods.filter(
      (item) => item.accessor === accessor && exceptions[measure].take(methodName(item)) === null,
    );
    const uncovered = due.filter((item) => !ran.has(item.id)).map(methodName);
    const coveredBy = new Map(
      due.flatMap((item) => {
        const by = ran.get(item.id);
        return by === undefined ? [] : [[methodName(item), by] as const];
      }),
    );
    return { total: due.length, coveredBy, uncovered: uncovered.sort() };
  };
  return {
    methods: counted("methods", false),
    properties: counted("properties", true),
    exceptions,
  };
}
