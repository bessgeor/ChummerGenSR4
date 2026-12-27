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
import { sha256Lines, sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import type { LevelCapture } from "../widening/level-capture.js";
import { goalSha256, metPath } from "../goal/met-goal.js";
import { comparedPath, originalMethodsPath } from "./coverage-goal.js";
import { CoverageGoalSchema, type CoverageGoal } from "../goal/goal-file.js";
import { measureNames, type MeasureName } from "./coverage-measure.js";
import {
  brokenWays,
  declareWays,
  keptWaysPath,
  type DeclaredWays,
  type Reached,
} from "./declared-ways.js";
import {
  describeMeasures,
  isReached,
  measureOf,
  type ComparisonReport,
  type CoverageOutcome,
  type CoverageReport,
  type Measures,
} from "./coverage-report.js";
import {
  caseSha256,
  countedNames,
  methodCoverage,
  MethodListSchema,
  MethodRunSchema,
  readMethodRuns,
  type MethodRun,
} from "./method-runs.js";
import { methodLists } from "./original-app.js";
import { sharedMethods, type SharedMethods } from "./original-methods.js";
import { screenCoverage, screenItems, type ComparedCapture } from "./screen-coverage.js";
import { adapter } from "../adapter.js";

const executable = adapter.executable;

/** Cases one run of an app that notes its methods takes; an interruption loses at most one run. */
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
  /** Where the runs of cases are kept between threads. */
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
  /** The app the thread captured beside the original: its counting copy, or the build. */
  readonly app: string;
  /** Everything else that decides what a capture shows: the machine, the app's data, the tools. */
  readonly conditions: readonly string[];
  readonly signal?: AbortSignal;
};

/** The comparison of a build with the original, once the cases cover enough. */
export type ComparisonInput = CoverageInput & {
  /** The identity of the source the app was built from. */
  readonly source: string;
};

const SavesSchema = z.strictObject({
  characters: z.number().int().nonnegative(),
  differing: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
});
type Saves = z.infer<typeof SavesSchema>;

/** The runs of one app beside the original: where they are kept, and the app. */
type Runs = {
  readonly folder: string;
  readonly app: string;
  readonly label: string;
};

/**
 * Measures what the cases cover on the original app, and later whether a build does the same.
 */
export class CoverageService {
  constructor(private readonly dependencies: CoverageDependencies) {}

  /**
   * Measures the coverage on the original alone: the thread's captures ran it beside a copy that
   * notes its methods. Writes the thread's `coverage.json` and records the goal when it is met.
   */
  async measure(given: CoverageInput): Promise<CoverageOutcome> {
    const input = { ...given, goal: this.current(given.goal) };
    const { goal, threadId } = input;
    const { folder, log } = this.dependencies;
    const suite = this.dependencies.allCases(input.options.caseFile);
    const lists = methodLists(input.app);
    const original = readDocument(lists.original, MethodListSchema);
    const library = readDocument(lists.library, MethodListSchema);
    const runs: Runs = {
      folder: this.keptFolder(input, "original", sha256Text(JSON.stringify(original))),
      app: input.app,
      label: "coverage",
    };
    const manifest = readDocument(
      join(input.threadFolder, "inventory", "coverage-manifest.json"),
      CoverageManifestSchema,
    );
    const methods = await this.originalRuns(input, suite, runs, manifest);
    const saves = await this.saves(input, suite, runs);
    const found = this.report(input, suite, methods, saves, sharedMethods(library, original));
    const ways = declareWays(goal, suite, found.reached);
    const broken = found.report.met ? this.brokenWays(input, suite, manifest, ways) : null;
    // A goal that nothing would keep is not met yet.
    const report = { ...found.report, met: found.report.met && broken === null };
    const path = join(input.threadFolder, "coverage.json");
    writeDocument(path, report);
    log(`Coverage: ${describeMeasures(report.measures)}; the uncovered are in ${path}`);
    if (broken !== null) log(`Coverage: not met, as its ways do not keep it. ${broken}`);
    if (report.met) {
      writeDocument(keptWaysPath(folder, goal), ways);
      writeDocument(originalMethodsPath(folder), original);
      this.record(metPath(folder, goal), goal, threadId);
    }
    return { goal: goal.name, met: report.met, measures: report.measures };
  }

  /**
   * Whether a build does what the original did in every case of the suite, before a goal changes
   * the source: every capture matches, every test character is saved alike, and a matching case
   * ran each method that the original lacks. Writes `compared.json`; null when it does, else why not.
   */
  async compare(given: ComparisonInput): Promise<string | null> {
    const input = { ...given, goal: this.current(given.goal) };
    const { goal, threadId, threadFolder } = input;
    const { folder, log, host } = this.dependencies;
    const listed = originalMethodsPath(folder);
    if (!existsSync(listed)) {
      throw new SetupError(`${listed} is missing, so no method can be told to be new.`);
    }
    const suite = this.dependencies.allCases(input.options.caseFile);
    const tool = await host.prepareInstrument(input.signal);
    const kept = this.keptFolder(input, input.source, goal.measure.library, tool);
    const runs: Runs = { folder: kept, app: join(kept, "app"), label: "comparison" };
    const methods = await this.buildRuns(input, suite, runs);
    const saves = await this.saves(input, suite, { ...runs, app: input.app });
    const library = readDocument(join(kept, "methods.json"), MethodListSchema);
    const { added } = sharedMethods(library, readDocument(listed, MethodListSchema));
    const model = methodCoverage(added, [...methods.values()], goal.measure);
    const differing = suite.map((item) => item.name).filter((name) => !methods.has(name));
    const notRun = [...model.methods.uncovered, ...model.properties.uncovered];
    const report: ComparisonReport = {
      schemaVersion: 1,
      threadId,
      goal: goal.name,
      same: differing.length + saves.differing.length + notRun.length === 0,
      cases: suite.length,
      differing,
      characters: saves.differing,
      notRun,
    };
    const path = join(threadFolder, "compared.json");
    writeDocument(path, report);
    if (report.same) {
      log(`Comparison: the build does what the original did in all ${suite.length} cases.`);
      this.record(comparedPath(folder, goal), goal, threadId);
      return null;
    }
    const reason =
      `held until the build does what the original did: ${differing.length} of ` +
      `${suite.length} cases differ, ${saves.differing.length} of ${saves.characters} characters ` +
      `are saved otherwise, ${notRun.length} methods that only the build has were not run ` +
      `(${path})`;
    log(`Comparison: ${reason}`);
    return reason;
  }

  /** What of the thread's own source the ways would leave without a case; null when nothing. */
  private brokenWays(
    { goal, threadFolder }: CoverageInput,
    suite: readonly PlannedCase[],
    manifest: CoverageManifest,
    ways: DeclaredWays,
  ): string | null {
    const path = join(threadFolder, "inventory", "source-inventory.json");
    const inventory = readDocument(path, SourceInventorySchema);
    const items = screenItems(inventory, manifest, goal.measure);
    return brokenWays({ goal, ways, suite, inventory, items });
  }

  /** A thread keeps its goal; one that an earlier program wrote is taken as the file has it now. */
  private current(goal: CoverageGoal): CoverageGoal {
    const kept = CoverageGoalSchema.safeParse(goal).success;
    return kept ? goal : this.dependencies.readGoal(goal.name);
  }

  private record(path: string, goal: CoverageGoal, thread: string): void {
    const metUtc = this.dependencies.now().toISOString();
    writeDocument(path, { goalSha256: goalSha256(goal), thread, metUtc });
  }

  /** Where the results are that hold for one app and the same conditions. */
  private keptFolder({ options, conditions }: CoverageInput, ...app: readonly string[]): string {
    const key = sha256Lines([...app, ...conditions, String(options.threshold)]);
    return join(this.dependencies.folder, key.slice(0, 16));
  }

  private keptRuns(suite: readonly PlannedCase[], { folder }: Runs): Map<string, MethodRun> {
    return new Map(
      suite.flatMap((item) => {
        const path = this.runPath(folder, item);
        return existsSync(path) ? [[item.name, readDocument(path, MethodRunSchema)] as const] : [];
      }),
    );
  }

  /**
   * The cases that showed the same twice in the original, with the methods they ran: the thread's
   * own captures say it, and a case that they do not say it of runs once more.
   */
  private async originalRuns(
    input: CoverageInput,
    suite: readonly PlannedCase[],
    runs: Runs,
    manifest: CoverageManifest,
  ): Promise<ReadonlyMap<string, MethodRun>> {
    const due = () => {
      const found = this.keptRuns(suite, runs);
      return suite.filter((item) => !found.has(item.name));
    };
    const missing = new Set(due().map((item) => item.name));
    for (const { runFolder } of manifest.runs) {
      if (!readRunObservation(runFolder).cases.some((item) => missing.has(item.case))) continue;
      this.keep(readMethodRuns(runFolder), suite, runs);
    }
    const left = due();
    if (left.length > 0) {
      this.dependencies.log(`Coverage: ${left.length} of ${suite.length} cases run once more.`);
      await this.runCases(input, left, suite, runs, false);
    }
    return this.keptRuns(suite, runs);
  }

  /** Runs the cases that no earlier run of the same source covered in the instrumented build. */
  private async buildRuns(
    input: ComparisonInput,
    suite: readonly PlannedCase[],
    runs: Runs,
  ): Promise<ReadonlyMap<string, MethodRun>> {
    const found = this.keptRuns(suite, runs);
    const due = suite.filter((item) => !found.has(item.name));
    if (due.length === 0) return found;
    this.dependencies.log(`Comparison: ${due.length} of ${suite.length} cases run in the build.`);
    await this.instrumentBuild(input, runs);
    await this.runCases(input, due, suite, runs, true);
    return this.keptRuns(suite, runs);
  }

  private keep(
    matched: readonly MethodRun[],
    suite: readonly PlannedCase[],
    { folder }: Runs,
  ): void {
    for (const run of matched) {
      const item = suite.find((entry) => entry.name === run.case);
      if (item !== undefined) writeDocument(this.runPath(folder, item), run);
    }
  }

  /** Runs cases and keeps those that match; with `cached` a first time beside stored pictures. */
  private async runCases(
    input: CoverageInput,
    due: readonly PlannedCase[],
    suite: readonly PlannedCase[],
    runs: Runs,
    cached: boolean,
  ): Promise<void> {
    for (let start = 0; start < due.length; start += casesPerRun) {
      const cases = due.slice(start, start + casesPerRun).map((item) => item.name);
      const label = `${runs.label} methods ${start / casesPerRun + 1}`;
      const run = async (due: readonly string[], options: RunOptions, name: string) => {
        const { runFolder } = await this.dependencies.host.capture({
          label: name,
          cases: due,
          captures: null,
          candidateExecutable: join(runs.app, executable),
          options,
          ...(input.signal === undefined ? {} : { signal: input.signal }),
        });
        const matched = readMethodRuns(runFolder).filter((item) => due.includes(item.case));
        this.keep(matched, suite, runs);
        return due.filter((item) => !matched.some((found) => found.case === item));
      };
      const left = cached ? await run(cases, input.options, label) : cases;
      // A disturbed capture, also one kept in the cache of the original's, is taken again live.
      if (left.length > 0)
        await run(left, { ...input.options, canonicalCache: null }, `${label} again`);
    }
  }

  private runPath(folder: string, item: PlannedCase): string {
    return join(folder, "cases", `${caseSha256(item).slice(0, 32)}.json`);
  }

  private async instrumentBuild(input: ComparisonInput, { folder, app }: Runs): Promise<void> {
    // Made anew: an interruption may have left it half changed.
    rmSync(app, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    mkdirSync(folder, { recursive: true });
    cpSync(input.app, app, { recursive: true });
    await this.dependencies.host.instrument({
      label: "comparison instrument",
      app,
      library: input.goal.measure.library,
      output: join(folder, "methods.json"),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
  }

  /** The test characters the app saves as the original does. */
  private async saves(
    input: CoverageInput,
    suite: readonly PlannedCase[],
    { folder, app, label }: Runs,
  ): Promise<Saves> {
    const characters = suite.filter((item) => !item.name.includes("@"));
    const key = sha256Lines(characters.map(caseSha256)).slice(0, 32);
    const path = join(folder, `saves-${key}.json`);
    if (existsSync(path)) return readDocument(path, SavesSchema);
    const request: SavesRequest = {
      label: `${label} saves`,
      folder: join(input.threadFolder, "coverage"),
      suite,
      executable: join(app, executable),
      options: input.options,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    };
    mkdirSync(request.folder, { recursive: true });
    const { capture } = this.dependencies.host;
    const first = await runSaves(capture, request);
    const run = isLost(first)
      ? await runSaves(capture, { ...request, label: `${label} saves again` })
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
    { shared, added }: SharedMethods,
  ): { readonly report: CoverageReport; readonly reached: Reached } {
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
      goal: goal.measure,
    });
    const model = methodCoverage(shared, [...runs.values()], goal.measure);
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
    const badlySaved = new Set(saves.differing.map((item) => item.name));
    const saved = suite
      .map((item) => item.name)
      .filter((name) => !name.includes("@") && !badlySaved.has(name));
    const reached: Reached = {
      controls: controls.coveredBy,
      actions: actions.coveredBy,
      messages: messages.coveredBy,
      tooltips: tooltips.coveredBy,
      methods: methods.coveredBy,
      properties: properties.coveredBy,
      characters: new Map(saved.map((name) => [name, name])),
    };
    const excepted = { ...screens.exceptions, ...model.exceptions };
    const report: CoverageReport = {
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
          const until = goal.measure.exceptions.find((item) => item.reason === reason)?.until;
          return {
            measure: name as keyof typeof excepted,
            reason,
            ...(until === undefined ? {} : { until }),
            items: [...items].sort(),
          };
        }),
      ),
      onlyInBuild: countedNames(added, goal.measure),
      blindSpots: goal.measure.blindSpots,
      casesWithoutMethods: suite.map((item) => item.name).filter((name) => !runs.has(name)),
    };
    return { report, reached };
  }
}

/**
 * Every capture of the thread's runs with whether two runs of the original showed the same. One
 * that differed there and matched when the case ran again counts: something had disturbed it.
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
