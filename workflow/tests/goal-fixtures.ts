import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  CoverageGoalSchema,
  goalsFolder,
  SourceGoalSchema,
  type CoverageGoal,
  type SourceGoal,
} from "../src/goal/goal-file.js";
import type { ClosureRequest, GoalHost, TestOutcome, TestRequest } from "../src/goal/goal-host.js";
import type { GoalPlan } from "../src/goal/goal-schemas.js";
import type { ClosureReport } from "../src/goal/model-assessment.js";
import type { GoalSteps } from "../src/graph/workflow-graph.js";
import type { GoalOptions } from "../src/options/run-options.js";
import type { ReviewOutput } from "../src/repair/review.js";
import type { LevelCapture } from "../src/widening/level-capture.js";
import type { JobCall, Reply } from "./diagnosis-harness.js";
import type { FakeWideningHost } from "./widening-fixtures.js";

/** The outcome of test projects whose tests pass, the one the fixture's plan names among them. */
export const passedTests = (tests = 3, ...names: string[]): TestOutcome => ({
  passed: true,
  tests,
  names: ["Unit.ModelTests.Loads", ...names],
});

const off = () => Promise.reject(new Error("the goal is off"));

/** The goal steps of a graph whose threads have no goal. */
export const noGoal: GoalSteps = {
  prepare: off,
  run: off,
  waitForQuota: off,
  finish: () => {
    throw new Error("the goal is off");
  },
};

export const fixtureGoal: SourceGoal = SourceGoalSchema.parse({
  schemaVersion: 2,
  name: "plain-model",
  title: "A model without XML",
  statements: [{ says: "The model has no XML.", proof: "measure", kept: "measure" }],
  step: "develop",
  measure: {
    tool: "model-closure",
    assembly: "Core.dll",
    root: "Model",
    forbiddenNamespaces: ["System.Xml"],
    targetFramework: ".NETStandard,",
  },
  preferences: { maximumFileLines: 5, maximumLineWidth: 40, wholeTypes: true },
  areas: ["Core/", "Chummer/", "tests/"],
  acceptance: {
    comparison: "The build shows the same.",
    tests: [
      { project: "tests/Unit.csproj", desktop: false },
      { project: "tests/Windows.csproj", desktop: true },
    ],
  },
  notes: [],
  approved: { date: "2026-12-27", pullRequest: 1 },
});

/** A goal of discoveries. */
export const fixtureCoverageGoal: CoverageGoal = CoverageGoalSchema.parse({
  schemaVersion: 2,
  name: "coverage",
  title: "Compare everything",
  statements: [{ says: "Cases compare the app.", proof: "measure", kept: "ways" }],
  step: "discover",
  targetsPerThread: 10,
  notes: [],
  approved: { date: "2026-12-27", pullRequest: 1 },
  measure: {
    tool: "coverage",
    library: "Core.dll",
    measuredOn: "original",
    counts: {
      controls: "shown",
      actions: "done",
      messages: "shown",
      tooltips: "shown",
      methods: "ran",
      properties: "used",
      characters: "saved",
    },
    atLeast: {
      controls: 0,
      actions: 50,
      messages: 0,
      tooltips: 0,
      methods: 50,
      properties: 50,
      characters: 100,
    },
    exceptions: [
      { reason: "a tool for developers", controls: "^frmMain\\.mnuFile$", methods: "\\.Print\\(" },
    ],
    blindSpots: ["Printing is not compared."],
  },
});

/** Writes the two goals into a project's folder, the model's after the coverage's, and returns the goals' folder. */
export function writeGoals(root: string): string {
  const folder = goalsFolder(root);
  mkdirSync(folder, { recursive: true });
  const model = { ...fixtureGoal, name: "character-model", after: fixtureCoverageGoal.name };
  for (const goal of [fixtureCoverageGoal, model]) {
    writeFileSync(join(folder, `${goal.name}.json`), JSON.stringify(goal));
  }
  return folder;
}

export const goalOptions: GoalOptions = {
  file: fixtureGoal,
  steps: 1,
  rounds: 3,
  reviewRounds: 2,
  budgetMinutes: 60,
  stepMinutes: 60,
};

export type GoalScript = {
  /**
   * What the tests of a project show in the `n`-th run of any tests, from 1; passed when absent.
   */
  readonly test?: (request: TestRequest, n: number) => TestOutcome | undefined;
  /**
   * What the build saved for a character in the `n`-th saves run, from 1; what the released app
   * saved when absent.
   */
  readonly saved?: (n: number, label: string) => string | undefined;
  /** The exit status of the `n`-th saves run; 0 when absent. */
  readonly savesStatus?: (n: number) => 0 | 1 | 2 | undefined;
  /** The app that failed in a run with status 2; the desktop when absent. */
  readonly lostSide?: "candidate";
};

/** The coverage of a case whose app on one side did not start. */
const lostCase = (name: string, side: "candidate") => ({
  case: name,
  characterFile: `${name}.chum`,
  mode: "build",
  plannedActions: 1,
  plannedCaptures: ["saved"],
  sides: [
    {
      side,
      source: "live",
      recordedActions: 0,
      contiguous: false,
      startupFailure: "the app did not start",
      failures: [],
      optionalAbsent: [],
      skippedOptional: [],
      filtered: 0,
      notRun: 1,
      captures: [],
    },
  ],
});

/**
 * A fake host for a goal: the closure counts the last word of the first forbidden namespace, `Xml`, in the `Core/` files of the source an
 * app was built from, and the target framework is .NET Standard once a file there says so.
 * Everything else of a widening is the widening's fake.
 */
export class FakeGoalHost implements GoalHost {
  readonly tests: TestRequest[] = [];
  readonly saves: string[] = [];
  readonly stopped: string[] = [];
  readonly closures: string[] = [];
  prepared = 0;

  constructor(
    private readonly widening: FakeWideningHost,
    private readonly repository: string,
    public script: GoalScript = {},
  ) {}

  async prepare(): Promise<void> {
    this.prepared++;
  }

  async closure(request: ClosureRequest): Promise<ClosureReport | string> {
    this.closures.push(request.label);
    const built = this.widening.builds.find((build) => join(build.output, "bin") === request.app);
    // The candidate the thread captured has no build of the widening's.
    const core = join(built?.source ?? this.repository, "Core");
    const files = readdirSync(core).map((name) => ({
      name,
      text: readFileSync(join(core, name), "utf8"),
    }));
    const [forbidden] = request.goal.measure.forbiddenNamespaces;
    const word = new RegExp(forbidden!.split(".").at(-1)!, "g");
    const report: ClosureReport = {
      schemaVersion: 1,
      root: request.goal.measure.root,
      assemblies: ["Core"],
      types: files.map((file) => file.name),
      targetFramework: files.some((file) => file.text.includes("netstandard"))
        ? ".NETStandard,Version=v2.0"
        : ".NETFramework,Version=v4.8.1",
      findings: files.flatMap((file) =>
        [...file.text.matchAll(word)].map(() => ({
          type: file.name,
          member: "Load",
          kind: "reference" as const,
          target: `${forbidden}.Used`,
        })),
      ),
      implementers: [],
    };
    mkdirSync(dirname(request.output), { recursive: true });
    writeFileSync(request.output, JSON.stringify(report));
    return report;
  }

  prepareInstrument(): Promise<string> {
    return Promise.reject(new Error("the goal waits for no coverage"));
  }

  instrument(): Promise<void> {
    return this.prepareInstrument().then(() => {});
  }

  readonly build: GoalHost["build"] = (request) => this.widening.build(request);

  readonly capture: LevelCapture = async (request) => {
    this.saves.push(request.label);
    const n = this.saves.length;
    const captured = await this.widening.capture({
      ...request,
      captures: ["saved"],
    });
    const status = this.script.savesStatus?.(n) ?? 0;
    if (status === 2) {
      const path = join(captured.runFolder, "coverage.json");
      const coverage = JSON.parse(readFileSync(path, "utf8")) as {
        valid: boolean;
        invalidReasons: string[];
        cases: unknown[];
      };
      writeFileSync(
        path,
        JSON.stringify({
          ...coverage,
          valid: false,
          invalidReasons: ["another program took the front"],
          cases:
            this.script.lostSide === undefined
              ? []
              : request.cases.map((name) => lostCase(name, this.script.lostSide!)),
        }),
      );
    }
    for (const name of request.cases) {
      const file = `${name.replace(/@.*/, "").replace(/^[a-z]+-/, "")}.chum`;
      for (const side of ["canonical", "candidate"] as const) {
        const folder = join(captured.runFolder, "characters", name, side);
        mkdirSync(folder, { recursive: true });
        const text = side === "candidate" ? this.script.saved?.(n, request.label) : undefined;
        writeFileSync(join(folder, file), text ?? "<character/>");
      }
    }
    return { ...captured, status };
  };

  stopTests(source: string): void {
    this.stopped.push(source);
  }

  async test(request: TestRequest): Promise<TestOutcome> {
    this.tests.push(request);
    return this.script.test?.(request, this.tests.length) ?? passedTests();
  }
}

export const goalPlan = (change: Partial<GoalPlan> = {}): GoalPlan => ({
  outcome: "task",
  reason: "It is the smallest step.",
  title: "Load the model outside of it",
  instructions: ["Move the loading out."],
  serves: ["SC1"],
  acceptance: ["The model loads nothing itself."],
  tests: [{ project: "tests/Unit.csproj", name: "Unit.ModelTests.Loads" }],
  files: ["Core/XmlManager.cs"],
  preparatory: false,
  cases: ["build-alpha"],
  roadmap: [],
  ...change,
});

const approved: ReviewOutput = { verdict: "approve", summary: "It holds.", findings: [] };
export const revise = (...findings: string[]): ReviewOutput => ({
  verdict: "revise",
  summary: "Not yet.",
  findings,
});

/** Writes files into the job's working folder and answers that it changed them. */
export function changed(
  files: Readonly<Record<string, string>>,
  reason = "Done.",
): (call: JobCall) => Reply {
  return (call) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(call.workspace.folder, path)), { recursive: true });
      writeFileSync(join(call.workspace.folder, path), text);
    }
    return { answer: { outcome: "changed", reason, summary: "The model no longer loads itself." } };
  };
}

export type GoalReplies = Partial<
  Record<
    "goal-plan" | "goal-challenge" | "goal-dev" | "goal-review" | "goal-audit",
    (call: JobCall, attempt: number) => Reply
  >
>;

/**
 * The agents of a goal: by default the plan is approved, the change removes the XML and every
 * review approves.
 */
export function goalReply(replies: GoalReplies = {}): (call: JobCall, attempt: number) => Reply {
  const standard: Required<GoalReplies> = {
    "goal-plan": () => ({ answer: goalPlan() }),
    "goal-challenge": () => ({ answer: approved }),
    "goal-dev": changed({ "Core/XmlManager.cs": "class Manager { /* netstandard */ }\r\n" }),
    "goal-review": () => ({ answer: approved }),
    "goal-audit": () => ({ answer: approved }),
  };
  return (call, attempt) => {
    const reply = { ...standard, ...replies }[call.kind as keyof GoalReplies];
    if (reply === undefined) throw new Error(`There is no answer for a ${call.kind} job.`);
    return reply(call, attempt);
  };
}
