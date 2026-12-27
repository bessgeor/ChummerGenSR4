import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import type { PlannedCase } from "../cases/case-plan.js";
import { differingSaves, isLost, runSaves, type SavesRequest } from "../goal/save-proof.js";
import { SetupError } from "../host/setup-error.js";
import {
  CoverageManifestSchema,
  type CoverageManifest,
} from "../inventory/coverage-manifest-document.js";
import { readRunObservation } from "../inventory/run-observations.js";
import { SourceInventorySchema } from "../inventory/source-inventory-document.js";
import type { RunOptions } from "../options/run-options.js";
import { sha256Lines } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import type { LevelCapture } from "../widening/level-capture.js";
import {
  CoverageGoalSchema,
  coverageGoalSha256,
  measureNames,
  metPath,
  type CoverageGoal,
  type MeasureName,
} from "./coverage-goal.js";
import {
  describeMeasures,
  isReached,
  measureOf,
  type CoverageOutcome,
  type CoverageReport,
  type Measures,
} from "./coverage-report.js";
import {
  caseSha256,
  methodCoverage,
  MethodListSchema,
  MethodRunSchema,
  readMethodRuns,
  type MethodRun,
} from "./method-runs.js";
import { screenCoverage, type ComparedCapture } from "./screen-coverage.js";
import { adapter } from "../adapter.js";

const executable = adapter.executable;

/** Cases one run of the instrumented app takes; an interruption loses at most one run. */
const casesPerRun = 10;

export type InstrumentRequest = {
  readonly label: string;
  /** The app's folder, whose library is changed in place. */
  readonly app: string;
  readonly library: string;
  /** Where the library's methods are listed. */
  readonly output: string;
  readonly signal?: AbortSignal;
};

/** The host work of a coverage measurement. */
export interface CoverageHost {
  /** Builds the instrumenting tool and returns what identifies it: it numbers the methods. */
  prepareInstrument(signal?: AbortSignal): Promise<string>;
  /** Makes the app in a folder note which methods of its library it runs. */
  instrument(request: InstrumentRequest): Promise<void>;
  readonly capture: LevelCapture;
}

export type CoverageDependencies = {
  readonly host: CoverageHost;
  /** Where runs of the instrumented app are kept between threads. */
  readonly folder: string;
  readonly readGoal: (name: string) => CoverageGoal;
  readonly allCases: (caseFile: string) => readonly PlannedCase[];
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

export type CoverageInput = {
  readonly threadId: string;
  readonly goal: CoverageGoal;
  readonly options: RunOptions;
  /** The thread's folder, with its inventory. */
  readonly threadFolder: string;
  /** The built app the thread captured, and the identity of its source. */
  readonly app: string;
  readonly source: string;
  /** Everything else that decides what a capture shows: the machine, the app's data, the tools. */
  readonly conditions: readonly string[];
  readonly signal?: AbortSignal;
};

const SavesSchema = z.strictObject({
  characters: z.number().int().nonnegative(),
  differing: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
});
type Saves = z.infer<typeof SavesSchema>;

/** Measures what the cases compare with the original app, on the source a thread captured. */
export class CoverageService {
  constructor(private readonly dependencies: CoverageDependencies) {}

  /** Writes the thread's `coverage.json` and records the goal when it is met. */
  async measure(given: CoverageInput): Promise<CoverageOutcome> {
    // A thread keeps its goal; one that an earlier program wrote is taken as the file has it now.
    const kept = CoverageGoalSchema.safeParse(given.goal).success;
    const input = kept ? given : { ...given, goal: this.dependencies.readGoal(given.goal.name) };
    const { goal, threadId } = input;
    const { folder, log, now } = this.dependencies;
    const suite = this.dependencies.allCases(input.options.caseFile);
    const tool = await this.dependencies.host.prepareInstrument(input.signal);
    const build = this.buildFolder(input, tool);
    const methods = await this.methodRuns(input, suite, build);
    const saves = await this.saves(input, suite, build);
    const report = this.report(input, suite, methods, saves, build);
    const path = join(input.threadFolder, "coverage.json");
    writeDocument(path, report);
    log(`Coverage: ${describeMeasures(report.measures)}; the uncovered are in ${path}`);
    if (report.met) {
      writeDocument(metPath(folder, goal), {
        goalSha256: coverageGoalSha256(goal),
        thread: threadId,
        metUtc: now().toISOString(),
      });
    }
    return { goal: goal.name, met: report.met, measures: report.measures };
  }

  /** Where the results are that hold for one source, one tool and the same conditions. */
  private buildFolder({ goal, options, source, conditions }: CoverageInput, tool: string): string {
    const key = sha256Lines([source, goal.library, tool, ...conditions, String(options.threshold)]);
    return join(this.dependencies.folder, key.slice(0, 16));
  }

  /** Runs the cases that no earlier run of the same source covered in the instrumented app. */
  private async methodRuns(
    input: CoverageInput,
    suite: readonly PlannedCase[],
    build: string,
  ): Promise<ReadonlyMap<string, MethodRun>> {
    const { log, host } = this.dependencies;
    const kept = new Map(suite.map((item) => [item.name, this.runPath(build, item)]));
    const known = () =>
      new Map(
        [...kept].flatMap(([name, path]) =>
          existsSync(path) ? [[name, readDocument(path, MethodRunSchema)] as const] : [],
        ),
      );
    const found = known();
    const due = suite.filter((item) => !found.has(item.name));
    if (due.length === 0) return found;
    log(`Coverage: ${due.length} of ${suite.length} cases run again to note their methods.`);
    const app = await this.instrumentedApp(input, build);
    for (let start = 0; start < due.length; start += casesPerRun) {
      const cases = due.slice(start, start + casesPerRun).map((item) => item.name);
      const label = `coverage methods ${start / casesPerRun + 1}`;
      const run = async (due: readonly string[], options: RunOptions, name: string) => {
        const { runFolder } = await host.capture({
          label: name,
          cases: due,
          captures: null,
          candidateExecutable: join(app, executable),
          options,
          ...(input.signal === undefined ? {} : { signal: input.signal }),
        });
        const matched = readMethodRuns(runFolder).filter((item) => due.includes(item.case));
        for (const item of matched) writeDocument(kept.get(item.case)!, item);
        return due.filter((item) => !matched.some((found) => found.case === item));
      };
      const left = await run(cases, input.options, label);
      // A disturbed capture, also one kept in the cache of the released app's, is taken again live.
      if (left.length > 0)
        await run(left, { ...input.options, canonicalCache: null }, `${label} again`);
    }
    return known();
  }

  private runPath(build: string, item: PlannedCase): string {
    return join(build, "cases", `${caseSha256(item).slice(0, 32)}.json`);
  }

  private async instrumentedApp(input: CoverageInput, build: string): Promise<string> {
    const app = join(build, "app");
    // Made anew: an interruption may have left it half changed.
    rmSync(app, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    mkdirSync(build, { recursive: true });
    cpSync(input.app, app, { recursive: true });
    await this.dependencies.host.instrument({
      label: "coverage instrument",
      app,
      library: input.goal.library,
      output: join(build, "methods.json"),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    return app;
  }

  /** The test characters the build saves as the original does. */
  private async saves(
    input: CoverageInput,
    suite: readonly PlannedCase[],
    build: string,
  ): Promise<Saves> {
    const characters = suite.filter((item) => !item.name.includes("@"));
    const key = sha256Lines(characters.map(caseSha256)).slice(0, 32);
    const path = join(build, `saves-${key}.json`);
    if (existsSync(path)) return readDocument(path, SavesSchema);
    const request: SavesRequest = {
      label: "coverage saves",
      folder: join(input.threadFolder, "coverage"),
      suite,
      executable: join(input.app, executable),
      options: input.options,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    };
    mkdirSync(request.folder, { recursive: true });
    const { capture } = this.dependencies.host;
    const first = await runSaves(capture, request);
    const run = isLost(first)
      ? await runSaves(capture, { ...request, label: "coverage saves again" })
      : first;
    if (isLost(run)) {
      // Not kept, so the next thread tries again.
      const reason = `not saved: ${run.reasons.join("; ").slice(0, 500) || "no reason"}`;
      return {
        characters: characters.length,
        differing: characters.map(({ name }) => ({ name, reason })),
      };
    }
    const differing = differingSaves(run).map(({ name, text }) => ({ name, reason: text }));
    const saves = { characters: characters.length, differing };
    writeDocument(path, saves);
    return saves;
  }

  private report(
    input: CoverageInput,
    suite: readonly PlannedCase[],
    runs: ReadonlyMap<string, MethodRun>,
    saves: Saves,
    build: string,
  ): CoverageReport {
    const { goal, threadId, threadFolder } = input;
    const inventory = join(threadFolder, "inventory");
    const manifest = readDocument(
      join(inventory, "coverage-manifest.json"),
      CoverageManifestSchema,
    );
    const screens = screenCoverage({
      inventory: readDocument(join(inventory, "source-inventory.json"), SourceInventorySchema),
      manifest,
      compared: comparedCaptures(manifest, runs),
      goal,
    });
    const listed = readDocument(join(build, "methods.json"), MethodListSchema);
    const model = methodCoverage(listed, [...runs.values()], goal);
    const { controls, actions, messages, tooltips } = screens;
    const { methods, properties } = model;
    const measure = (
      name: MeasureName,
      item: { readonly total: number; readonly uncovered: readonly unknown[] },
    ) => measureOf(goal, name, item.total, item.uncovered.length);
    const measures = {
      controls: measure("controls", controls),
      actions: measure("actions", actions),
      messages: measure("messages", messages),
      tooltips: measure("tooltips", tooltips),
      methods: measure("methods", methods),
      properties: measure("properties", properties),
      characters: measureOf(goal, "characters", saves.characters, saves.differing.length),
    } satisfies Measures;
    const excepted = { ...screens.exceptions, ...model.exceptions };
    return {
      schemaVersion: 2,
      threadId,
      goal: goal.name,
      met: measureNames.every((name) => isReached(measures[name])),
      measures,
      uncovered: {
        controls: [...controls.uncovered],
        actions: [...actions.uncovered],
        messages: [...messages.uncovered],
        tooltips: [...tooltips.uncovered],
        methods: [...methods.uncovered],
        properties: [...properties.uncovered],
        characters: saves.differing,
      },
      outOfReach: {
        controls: [...controls.outOfReach],
        actions: [...actions.outOfReach],
        messages: [...messages.outOfReach],
        tooltips: [...tooltips.outOfReach],
      },
      exceptions: Object.entries(excepted).flatMap(([name, { found }]) =>
        [...found].map(([reason, items]) => {
          const until = goal.exceptions.find((item) => item.reason === reason)?.until;
          return {
            measure: name as keyof typeof excepted,
            reason,
            ...(until === undefined ? {} : { until }),
            items: [...items].sort(),
          };
        }),
      ),
      blindSpots: goal.blindSpots,
      casesWithoutMethods: suite.map((item) => item.name).filter((name) => !runs.has(name)),
    };
  }
}

/**
 * Every capture of the thread's runs with whether it matched the original's. A capture that
 * differed there and matched when the case ran again in the instrumented app matched: something
 * else had disturbed it, or the thread would not have come this far.
 */
function comparedCaptures(
  manifest: CoverageManifest,
  runs: ReadonlyMap<string, MethodRun>,
): ReadonlyMap<string, readonly ComparedCapture[]> {
  const compared = new Map<string, readonly ComparedCapture[]>();
  for (const { runFolder } of manifest.runs) {
    const results = readDocument(join(runFolder, "results.json"), CaptureResultsSchema).results;
    for (const item of readRunObservation(runFolder).cases) {
      const captures = item.captures.flatMap(({ capture, actionIndex }) => {
        const row = results.find((entry) => entry.case === item.case && entry.capture === capture);
        // A capture without a comparison stays, so that an action before it is not taken as shown.
        if (actionIndex === null) return [];
        return [{ capture, actionIndex, matches: row?.passed === true || runs.has(item.case) }];
      });
      compared.set(item.case, captures);
    }
  }
  if (compared.size === 0) throw new SetupError("The thread's inventory read no capture run.");
  return compared;
}

/** Why a goal takes no step yet. */
export function heldReason(outcome: CoverageOutcome): string {
  return `held until the goal ${outcome.goal} is met: ${describeMeasures(outcome.measures)}`;
}
