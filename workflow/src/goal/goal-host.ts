import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import type { InstrumentRequest } from "../coverage/coverage-service.js";
import { MethodListSchema, methodName } from "../coverage/method-runs.js";
import type { HostRunner } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";
import { stopAppsArguments, stopAppsUnder } from "../host/stray-apps.js";
import type { WorkflowPaths } from "../paths.js";
import type { AttemptBuild } from "../repair/attempt-host.js";
import { fingerprintFiles } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import type { LevelCapture } from "../widening/level-capture.js";
import type { SourceGoal } from "./goal-file.js";
import { MethodChangesSchema, type ChangedMethod } from "./goal-reach.js";
import { ClosureReportSchema, type ClosureReport } from "./model-assessment.js";

export type ClosureRequest = {
  readonly label: string;
  /** The built app's folder, with the goal's library in it. */
  readonly app: string;
  readonly goal: SourceGoal;
  readonly output: string;
  readonly signal?: AbortSignal;
};

export type TestRequest = {
  readonly label: string;
  /** The source tree the tests are built from. */
  readonly source: string;
  readonly project: string;
  readonly desktop: boolean;
  /** Which of its tests run, as `dotnet test --filter` takes it; all without one. */
  readonly filter?: string;
  /** Where logs and results go; the desktop lanes must see it at the same path. */
  readonly folder: string;
  readonly signal?: AbortSignal;
};

export type ChangesRequest = {
  readonly label: string;
  /** Two folders of the built app, and the files in them whose methods are compared. */
  readonly before: string;
  readonly after: string;
  readonly files: readonly string[];
  readonly output: string;
  readonly signal?: AbortSignal;
};

export type ReachedRequest = {
  readonly label: string;
  /** A source tree in which `test` has built the project. */
  readonly source: string;
  readonly project: string;
  /** The library without which the project says nothing about the goal. */
  readonly library: string;
  /** The file whose methods are noted; null for the test program itself. */
  readonly instrumented: string | null;
  /** Where the list of methods goes. */
  readonly folder: string;
  readonly signal?: AbortSignal;
};

/** What a test project showed: passed, or why not. */
export type TestOutcome =
  | {
      readonly passed: true;
      readonly tests: number;
      /** The full names of the methods whose tests passed. */
      readonly names: readonly string[];
    }
  | {
      readonly passed: false;
      readonly stage: "build" | "tests";
      readonly failures: readonly string[];
      /** The names alone of the tests that failed; none for a build. */
      readonly names?: readonly string[];
    };

/** The host work of a goal's steps. */
export interface GoalHost {
  /** Builds the tool that reads the compiled model. */
  prepare(signal?: AbortSignal): Promise<void>;
  /**
   * Reads the compiled model; a string says why the build has none, such as a missing root type.
   */
  closure(request: ClosureRequest): Promise<ClosureReport | string>;
  /** Builds the tool that makes a library note which of its methods run, and identifies it. */
  prepareInstrument(signal?: AbortSignal): Promise<string>;
  instrument(request: InstrumentRequest): Promise<void>;
  readonly build: AttemptBuild;
  readonly capture: LevelCapture;
  test(request: TestRequest): Promise<TestOutcome>;
  /** The methods that are new or changed between two builds of the app. */
  changedMethods(request: ChangesRequest): Promise<readonly ChangedMethod[]>;
  /** The methods that the tests of a project run, by name; none when it does not use the library. */
  reached(request: ReachedRequest): Promise<readonly string[]>;
  /** Stops test programs that a killed run left in a source tree, whose files they hold. */
  stopTests(source: string): void;
}

/** At most this many failed tests, or characters of a build log, are shown to the developer. */
const shownFailures = 20;
const shownLog = 12_000;

/** Runs of a test project before its failures count, and how long one test may take. */
const testRounds = 3;
const hangTimeout = "15min";

const removal = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 } as const;

const entities: Readonly<Record<string, string>> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&amp;": "&",
  "&#xD;": "",
  "&#xA;": "\n",
};
const plain = (text: string) =>
  text.replace(/&(?:lt|gt|quot|apos|amp|#xD|#xA);/g, (found) => entities[found]!);

/**
 * The failed tests of a results file, by name with their message, and how many ran; a skipped test
 * did not run.
 */
export function readTestResults(trx: string): {
  readonly tests: number;
  readonly failed: ReadonlyMap<string, string>;
  /** The full names of the methods whose tests all passed. */
  readonly passed: readonly string[];
} {
  // A result shows a test's display name; its definition says which method it is.
  const methods = new Map<string, string>();
  for (const [unit] of trx.matchAll(/<UnitTest\b[\s\S]*?<\/UnitTest>/g)) {
    const id = /^<UnitTest\b[^>]*\sid="([^"]*)"/.exec(unit)?.[1];
    const method = /<TestMethod\b[^>]*/.exec(unit)?.[0] ?? "";
    const className = /\sclassName="([^"]*)"/.exec(method)?.[1];
    const name = /\sname="([^"]*)"/.exec(method)?.[1];
    if (id !== undefined && className !== undefined && name !== undefined)
      methods.set(id, plain(`${className}.${name}`));
  }
  const passed = new Set<string>();
  const others = new Set<string>();
  const failed = new Map<string, string>();
  let tests = 0;
  for (const found of trx.matchAll(
    /<UnitTestResult\b([^>]*?)(\/>|>([\s\S]*?)<\/UnitTestResult>)/g,
  )) {
    const [, attributes = "", , body = ""] = found;
    const method = methods.get(/\btestId="([^"]*)"/.exec(attributes)?.[1] ?? "");
    const isPassed = /\boutcome="Passed"/.test(attributes);
    if (method !== undefined) (isPassed ? passed : others).add(method);
    if (/\boutcome="NotExecuted"/.test(attributes)) continue;
    tests++;
    if (isPassed) continue;
    const name = plain(/\btestName="([^"]*)"/.exec(attributes)?.[1] ?? "a test without a name");
    failed.set(
      name,
      plain(/<Message>([\s\S]*?)<\/Message>/.exec(body)?.[1] ?? "no message").trim(),
    );
  }
  return { tests, failed, passed: [...passed].filter((name) => !others.has(name)) };
}

/** The tests that a run which crashed or was stopped had begun, from its sequence files. */
export function unfinishedTests(folder: string): string[] {
  if (!existsSync(folder)) return [];
  const found = new Set<string>();
  for (const entry of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    if (!/^Sequence_.*\.xml$/.test(basename(entry))) continue;
    for (const [test] of readFileSync(join(folder, entry), "utf8").matchAll(/<Test\b[^>]*>/g)) {
      const name = /\bDisplayName="([^"]*)"/.exec(test)?.[1] ?? /\bName="([^"]*)"/.exec(test)?.[1];
      if (/\bCompleted="False"/.test(test) && name !== undefined) found.add(plain(name));
    }
  }
  return [...found];
}

/** The errors of a build log, or its end when it names none. */
export function buildErrors(log: string): string {
  const errors = [
    ...new Set(
      log
        .split(/\r?\n/)
        .filter((line) => /\berror\b/i.test(line))
        .map((line) => line.trim()),
    ),
  ];
  const text = errors.length === 0 ? log.slice(-shownLog) : errors.join("\n");
  return text.length <= shownLog ? text : `${text.slice(0, shownLog)}\n[cut]`;
}

const DependenciesSchema = z.looseObject({
  runtimeTarget: z.looseObject({ name: z.string() }),
  targets: z.record(z.string(), z.record(z.string(), z.unknown())),
  libraries: z.record(z.string(), z.unknown()),
});

/** Adds the probe to the files a .NET program may load, which are those its `deps.json` lists. */
export function listProbe(path: string): void {
  const listed = readDocument(path, DependenciesSchema);
  const key = "Parity.ReachProbe/1.0.0";
  const target = listed.runtimeTarget.name;
  const own = { ...listed.targets[target], [key]: { runtime: { "Parity.ReachProbe.dll": {} } } };
  const library = { type: "reference", serviceable: false, sha512: "" };
  const text = JSON.stringify({
    ...listed,
    targets: { ...listed.targets, [target]: own },
    libraries: { ...listed.libraries, [key]: library },
  });
  writeFileSync(path, text);
}

/** The goal's work on this machine: the dotnet tools in the CPU pool, windows on a desktop lane. */
export class ProcessGoalHost implements GoalHost {
  constructor(
    private readonly paths: WorkflowPaths,
    private readonly host: HostRunner,
    readonly build: AttemptBuild,
    readonly capture: LevelCapture,
    private readonly stopStrayApps: (folder: string) => void = stopAppsUnder,
  ) {}

  private tool(name: string): string {
    return join(this.paths.harnessRoot, "parity", "src", name);
  }

  private program(name: string): string {
    return join(this.tool(name), "bin", "Release", "net10.0", `${name}.dll`);
  }

  async prepare(signal?: AbortSignal): Promise<void> {
    for (const name of ["Parity.ModelClosure", "Parity.MethodChanges", "Parity.ModelReach"])
      await this.buildTool(name, signal);
  }

  private async buildTool(name: string, signal: AbortSignal | undefined): Promise<void> {
    const status = await this.dotnet(
      `build ${name}`,
      [
        "build",
        join(this.tool(name), `${name}.csproj`),
        "-c",
        "Release",
        "--nologo",
        "-v",
        "quiet",
      ],
      signal,
    );
    if (status !== 0) throw new SetupError(`The ${name} build failed (exit ${status}).`);
  }

  async prepareInstrument(signal?: AbortSignal): Promise<string> {
    await this.buildTool("Parity.ModelReach", signal);
    const program = this.program("Parity.ModelReach");
    return fingerprintFiles(dirname(program), [basename(program), "Parity.ReachProbe.dll"]);
  }

  async instrument({ label, app, library, output, signal }: InstrumentRequest): Promise<void> {
    const status = await this.dotnet(
      label,
      [this.program("Parity.ModelReach"), "--app", app, "--library", library, "--output", output],
      signal,
    );
    if (status !== 0)
      throw new SetupError(`${label} exited with ${status} (see its output above).`);
  }

  async closure(request: ClosureRequest): Promise<ClosureReport | string> {
    const model = request.goal.measure;
    const assembly = join(request.app, model.assembly);
    if (!existsSync(assembly)) return `the build has no ${model.assembly}`;
    rmSync(request.output, { force: true });
    const status = await this.dotnet(
      request.label,
      [
        this.program("Parity.ModelClosure"),
        "--assembly",
        assembly,
        "--root",
        model.root,
        ...model.forbiddenNamespaces.flatMap((name) => ["--forbid", name]),
        "--output",
        request.output,
      ],
      request.signal,
    );
    if (status === 3)
      return `${model.assembly} could not be checked: is ${model.root} still there?`;
    if (status !== 0 && status !== 1) {
      throw new SetupError(`${request.label} exited with ${status} (see its output above).`);
    }
    return readDocument(request.output, ClosureReportSchema);
  }

  async changedMethods(request: ChangesRequest): Promise<readonly ChangedMethod[]> {
    const { label, before, after, files, output, signal } = request;
    rmSync(output, { force: true });
    const program = this.program("Parity.MethodChanges");
    const status = await this.dotnet(label, [program, before, after, output, ...files], signal);
    if (status !== 0)
      throw new SetupError(`${label} exited with ${status} (see its output above).`);
    return readDocument(output, MethodChangesSchema).methods;
  }

  async reached(request: ReachedRequest): Promise<readonly string[]> {
    const { label, source, project, library, instrumented, folder, signal } = request;
    const name = basename(project, ".csproj");
    const release = join(source, dirname(project), "bin", "Release");
    const built = readdirSync(release)
      .map((item) => join(release, item))
      .find((item) => existsSync(join(item, `${name}.dll`)) && !item.endsWith("-reach"));
    if (built === undefined) throw new SetupError(`${project} is not built in ${release}.`);
    if (!existsSync(join(built, library))) return [];
    // A copy beside it, so the tests that were judged stay as they are and find their data.
    const copy = `${built}-reach`;
    rmSync(copy, removal);
    cpSync(built, copy, { recursive: true });
    const list = join(folder, `${name}-methods.json`);
    await this.instrument({
      label: `${label} (${name})`,
      app: copy,
      library: instrumented ?? `${name}.dll`,
      output: list,
      ...(signal === undefined ? {} : { signal }),
    });
    listProbe(join(copy, `${name}.deps.json`));
    const args = ["test", join(copy, `${name}.dll`), "--nologo", "--blame-hang-timeout"];
    const results = ["--results-directory", join(folder, `${name}-reach`)];
    const dump = ["--blame-hang-dump-type", "none"];
    let status = 1;
    for (let round = 1; round <= testRounds && status !== 0; round++) {
      try {
        status = await this.dotnet(label, [...args, hangTimeout, ...dump, ...results], signal);
      } finally {
        this.stopStrayApps(source);
      }
    }
    if (status !== 0)
      throw new SetupError(
        `${label}: the tests of ${project} pass, but not when their methods are noted.`,
      );
    const { methods } = readDocument(list, MethodListSchema);
    const names = new Map(methods.map((item) => [`${item.id}`, methodName(item)]));
    const notes = join(copy, "reach");
    const lines = (existsSync(notes) ? readdirSync(notes) : []).flatMap((file) =>
      // The first line is the command.
      readFileSync(join(notes, file), "utf8").split(/\r?\n/).slice(1),
    );
    rmSync(copy, removal);
    return [...new Set(lines)].flatMap((id) => names.get(id) ?? []);
  }

  stopTests(source: string): void {
    this.stopStrayApps(source);
  }

  async test(request: TestRequest): Promise<TestOutcome> {
    const { label, folder, signal } = request;
    const name = basename(request.project, ".csproj");
    const project = join(request.source, request.project);
    if (!existsSync(project))
      return { passed: false, stage: "build", failures: [`${request.project} is missing`] };
    mkdirSync(folder, { recursive: true });
    const log = join(folder, `${name}.log`);
    const built = await this.dotnet(
      `${label} build`,
      [
        "build",
        project,
        "-c",
        "Release",
        "--nologo",
        "-v",
        "quiet",
        `-flp:LogFile=${log};Verbosity=minimal;Encoding=UTF-8`,
      ],
      signal,
    );
    if (built !== 0) {
      const text = existsSync(log) ? readFileSync(log, "utf8") : `the build exited with ${built}`;
      return { passed: false, stage: "build", failures: [buildErrors(text)] };
    }
    // Something else may disturb a run, so one clean run of a few is enough. Tests that fail in every
    // run are the change's doing, and so is whatever the last one shows when no run is clean.
    const failures: ReadonlyMap<string, string>[] = [];
    let shown: [string, string][] = [];
    for (let round = 1; round <= testRounds; round++) {
      const { tests, failed, passed } = await this.run(request, name, round);
      if (failed.size === 0) return { passed: true, tests, names: passed };
      failures.push(failed);
      const always = [...failed].filter(([test]) => failures.every((run) => run.has(test)));
      shown = always.length > 0 ? always : [...failed];
      if (round > 1 && always.length > 0) break;
    }
    const more = shown.length > shownFailures ? [`and ${shown.length - shownFailures} more`] : [];
    return {
      passed: false,
      stage: "tests",
      names: shown.map(([test]) => test),
      failures: [
        ...shown
          .slice(0, shownFailures)
          .map(([test, message]) => `${test}: ${message.slice(0, 1500)}`),
        ...more,
      ],
    };
  }

  private async run(
    request: TestRequest,
    name: string,
    round: number,
  ): Promise<ReturnType<typeof readTestResults>> {
    const folder = join(request.folder, `${name}-${round}`);
    rmSync(folder, removal);
    const results = join(folder, "results.trx");
    let status: number;
    try {
      status = await this.host.run({
        resource: request.desktop ? "desktop" : "cpu",
        label: request.label,
        command: "dotnet",
        args: [
          "test",
          join(request.source, request.project),
          "-c",
          "Release",
          "--no-build",
          "--nologo",
          ...(request.filter === undefined ? [] : ["--filter", request.filter]),
          "--logger",
          `trx;LogFileName=${basename(results)}`,
          "--results-directory",
          folder,
          // An endless loop or a dialog nobody answers would hold the desktop for good.
          "--blame-hang-timeout",
          hangTimeout,
          "--blame-hang-dump-type",
          "none",
        ],
        ...(request.signal === undefined ? {} : { signal: request.signal }),
      });
    } finally {
      // The test program outlives a run that was stopped, and keeps its windows and files.
      this.stopStrayApps(request.source);
    }
    if (status !== 0 && request.desktop) await this.stopOnLanes(request);
    const read = existsSync(results)
      ? readTestResults(readFileSync(results, "utf8"))
      : { tests: 0, failed: new Map<string, string>(), passed: [] };
    const failed = new Map(read.failed);
    for (const test of unfinishedTests(folder))
      failed.set(test, `did not finish: it crashed or was stopped after ${hangTimeout}`);
    if (read.tests === 0 && failed.size === 0) failed.set(name, `no test ran (exit ${status})`);
    if (status !== 0 && failed.size === 0)
      failed.set(name, `the test run exited with ${status} although no test failed`);
    return { tests: read.tests, failed, passed: read.passed };
  }

  /** Stops what a failed run left on another lane, whose session only a command there can reach. */
  private async stopOnLanes({ label, source, signal }: TestRequest): Promise<void> {
    if (this.host.lanes.length < 2) return;
    for (const lane of this.host.lanes)
      await this.host.run({
        resource: "cpu",
        lane,
        label: `${label} cleanup`,
        command: "powershell.exe",
        args: stopAppsArguments(source),
        ...(signal === undefined ? {} : { signal }),
      });
  }

  private dotnet(
    label: string,
    args: readonly string[],
    signal: AbortSignal | undefined,
  ): Promise<number> {
    return this.host.run({
      resource: "cpu",
      label,
      command: "dotnet",
      args,
      ...(signal === undefined ? {} : { signal }),
    });
  }
}
