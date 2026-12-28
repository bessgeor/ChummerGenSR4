import type { SourceGoal } from "../goal/goal-file.js";
import type { IntentQuestion } from "../goal/intent-prompts.js";
import {
  AskingSchema,
  researchDimensions,
  validateAsking,
  WrittenSchema,
  type Asking,
  type PersonAnswer,
  type PersonQuestion,
  type ResearchDimension,
} from "../goal/intent-schemas.js";
import type { ModelAssessment } from "../goal/model-assessment.js";
import { SetupError } from "../host/setup-error.js";
import { readRecords, writeRecord, type EngineRecords } from "./engine-records.js";
import { PhaseDriver } from "./phase-driver.js";
import {
  PersonNeeded,
  phaseGraph,
  type Change,
  type PhaseDependencies,
  type PhaseWork,
  type Position,
} from "./phase-graph.js";
import { assignments, researchHandoff, researchQuestions } from "./research-handoff.js";

const intentFile = ".project/intent/INTENT.md";
const inResearch = (name: string) => `.project/research/${name}`;
const mapFile = inResearch("evidence-codebase.md");
const auditFile = inResearch("DOCS-AUDIT.md");
const handoffFile = inResearch("RESEARCH.md");
const decisionsFile = inResearch("SYNTHESIS.md");
const subjectOf = (dimension: ResearchDimension) => `research-${dimension}`;
const evidenceFile = (dimension: ResearchDimension) => inResearch(`evidence-${dimension}.md`);

export type IntentInput = PhaseWork & {
  readonly goal: SourceGoal;
  readonly assessment: ModelAssessment;
  /** What a person said so far, to whatever question. */
  readonly answers: readonly PersonAnswer[];
};

export type IntentEnd = {
  /** Why the goal is not ready for a person's approval; null when it is. */
  readonly reason: string | null;
  /** What a person has to answer, after which the work goes on when it is run again. */
  readonly questions: readonly PersonQuestion[];
  readonly spentMs: number;
  /** The records of the jobs. */
  readonly jobs: readonly string[];
};

const nodes = ["inspect", "define", "research", "decide"] as const;
type Node = (typeof nodes)[number];

/**
 * Takes a goal that a person wrote through GSD Path's phases before the plan: inspect, define,
 * research and decide, each done by jobs with GSD Path's own instructions and closed by its gate.
 * What only a person can say is asked. It ends where the person has to approve the goal, and never
 * goes on by itself. Each phase is a checkpoint, and each may run twice.
 */
export async function defineGoal(
  dependencies: PhaseDependencies,
  input: IntentInput,
  signal: AbortSignal,
): Promise<IntentEnd> {
  const { engine, now, log } = dependencies;
  const { goal, assessment, answers, project } = input;
  const driver = new PhaseDriver(engine, project);
  const { over, sendBack, ask, start } = phaseGraph(dependencies, input, signal);
  const said = new Set(answers.map(({ question }) => question));
  const today = now().toISOString().slice(0, 10);
  const brief = { goal, assessment, answers, today };

  const request = (
    asked: IntentQuestion,
    subject: string,
    commit: string,
    findings: Position["findings"],
  ) => ({
    asked: { ...asked, brief, skill: engine.skill, findings },
    subject,
    commit,
    writes: true,
  });

  /** Starts a phase, or goes on with it; a phase that is over already is not done again. */
  const enter = async (phase: Node, before: string): Promise<"work" | "done"> => {
    const state = await driver.state(signal);
    const at = `${state.phase}/${state.status}`;
    if (at === `${before}/done`) await driver.move(`${phase} started`, phase, "active", signal);
    else if (at === `${phase}/done`) return "done";
    else if (at !== `${phase}/active`)
      throw new SetupError(`GSD Path is at ${at}, where its phase ${phase} cannot be done.`);
    return "work";
  };
  const passed = (next: string): Change => ({ next, tries: 0, findings: [], questions: [] });

  /** Takes the files that a job was to write, and says which are missing. */
  const take = (written: EngineRecords, ...paths: string[]): string[] => {
    for (const path of paths)
      if (written[path] !== undefined)
        // The job worked in a copy, and a record has to name the project.
        writeRecord(
          project,
          path,
          written[path].replace(/^Repo root: .*$/m, () => `Repo root: ${project}`),
        );
    return paths.filter((path) => written[path] === undefined).map((path) => `${path} is missing`);
  };
  const stuckOf = (answers: readonly { output: { outcome: string; summary: string } }[]) =>
    answers.find(({ output }) => output.outcome === "stuck")?.output.summary;

  const inspect = async (position: Position): Promise<Change> => {
    if ((await enter("inspect", "")) === "done") return passed("define");
    const { tries, findings } = position;
    const head = await driver.head();
    const inventory = await driver.documents(signal);
    const isWanted = (path: string) =>
      readRecords(project)[path] === undefined || findings.some((text) => text.includes(path));
    const jobs = [
      { path: mapFile, asked: { kind: "inspect-code" }, subject: "inspect-code" },
      {
        path: auditFile,
        asked: { kind: "inspect-docs", inventory, commit: head },
        subject: "inspect-docs",
      },
    ] as const;
    const requests = jobs
      .filter(({ path }) => isWanted(path))
      .map(({ path, asked, subject }) => ({
        ...request(
          asked,
          subject,
          head,
          findings.filter((text) => text.includes(path)),
        ),
        kind: "goal-inspect" as const,
        schema: WrittenSchema,
        validate: () => [],
      }));
    return ask(position, requests, async (ended, isWhole) => {
      // Each copy also holds the other's file, as it was before.
      for (const { subject, written } of ended)
        take(written, jobs.find((job) => job.subject === subject)!.path);
      if (!isWhole) return {};
      const stuck = stuckOf(ended);
      if (stuck !== undefined) return over(`the project could not be inspected: ${stuck}`);
      const files = readRecords(project);
      const problems = jobs.flatMap(({ path }) => (files[path] ? [] : [`${path} is missing`]));
      if (files[mapFile] !== undefined && !/^## Map\s+\S/m.test(files[mapFile]))
        problems.push(`${mapFile} has no map`);
      const gap = files[auditFile] === undefined ? null : await driver.auditGap(signal);
      if (gap !== null) problems.push(`${auditFile}: ${gap}`);
      if (problems.length > 0) return sendBack("inspect", tries + 1, problems);
      await driver.move("inspection artifacts passed", "inspect", "done", signal);
      return passed("define");
    });
  };

  /** Stops until a person answered everything that a job asked. */
  const requireAnswers = ({ questions }: Position) => {
    const open = questions.filter(({ question }) => !said.has(question));
    if (open.length > 0)
      throw new PersonNeeded(`questions that wait for an answer: ${open.length}`);
  };

  /** Runs the one job of a phase that may ask; `check` is what its files have to pass. */
  const write = async (
    node: "define" | "decide",
    position: Position,
    paths: readonly string[],
    check: (output: Asking) => Promise<string[]>,
  ): Promise<Change> => {
    const head = await driver.head();
    const job = {
      ...request({ kind: node }, node, head, position.findings),
      kind: `goal-${node}` as const,
      schema: AskingSchema,
      validate: validateAsking,
    };
    return ask(position, [job], async ([answer]) => {
      if (answer === undefined) return {};
      const { output, written } = answer;
      if (output.outcome === "stuck") return over(`${node} is stuck: ${output.summary}`);
      if (output.outcome === "ask") {
        const isAnswered = output.questions.every(({ question }) => said.has(question));
        if (isAnswered)
          return sendBack(node, position.tries + 1, ["every question you asked has its answer"]);
        log(`${node} asks a person ${output.questions.length} questions.`);
        return { questions: output.questions };
      }
      const problems = take(written, ...paths);
      if (problems.length === 0) {
        for (const path of paths)
          if (/NEEDS-USER/.test(readRecords(project)[path]!))
            problems.push(`${path} holds a NEEDS-USER: ask it instead`);
        problems.push(...(await check(output)));
      }
      if (problems.length > 0) return sendBack(node, position.tries + 1, problems);
      log(`${node} is done: ${output.summary}`);
      return {};
    });
  };
  const isDone = (change: Change) =>
    change.next === undefined && change.questions === undefined && change.waiting === undefined;

  const gapOf = async (...phases: ("intent" | "research" | "decide")[]): Promise<string[]> => {
    const problems: string[] = [];
    for (const phase of phases) {
      const gap = await driver.handoffGap(phase, signal);
      if (gap !== null) problems.push(`GSD Path's check failed: ${gap}`);
    }
    return problems;
  };

  const define = async (position: Position): Promise<Change> => {
    requireAnswers(position);
    if ((await enter("define", "inspect")) === "done") return passed("research");
    const change = await write("define", position, [intentFile], async ({ research }) => {
      const questions = researchQuestions(readRecords(project)[intentFile]!);
      if (questions.length !== research.length)
        return [
          `the intent has ${questions.length} questions tagged [RESEARCH], and research names ` +
            `the dimensions of ${research.length}`,
        ];
      if (new Set(questions).size < questions.length)
        return ["the intent asks the same [RESEARCH] question twice"];
      writeRecord(project, handoffFile, researchHandoff(questions, research));
      return gapOf("intent");
    });
    if (!isDone(change)) return change;
    // GSD Path takes a milestone's name with no other event. Its approval comes after the decisions.
    await driver.move("milestone intent approved", "define", "done", signal, {
      milestone: goal.name,
    });
    return { ...change, ...passed("research") };
  };

  const research = async (position: Position): Promise<Change> => {
    if ((await enter("research", "define")) === "done") return passed("decide");
    const { tries, findings } = position;
    const head = await driver.head();
    const files = readRecords(project);
    const assigned = assignments(files[handoffFile]!);
    const requests = researchDimensions
      .filter((dimension) => assigned[dimension].length > 0)
      .filter((dimension) => {
        const path = evidenceFile(dimension);
        if (files[path] === undefined) return true;
        // A check that names no file could mean any of them.
        const named = findings.filter((text) => /evidence-\w+\.md/.test(text));
        return (
          findings.length > 0 &&
          (named.length === 0 || named.some((text) => text.includes(`evidence-${dimension}.md`)))
        );
      })
      .map((dimension) => ({
        ...request(
          { kind: "research", dimension, questions: assigned[dimension] },
          subjectOf(dimension),
          head,
          findings,
        ),
        kind: "goal-research" as const,
        web: true,
        schema: WrittenSchema,
        validate: () => [],
      }));
    return ask(position, requests, async (ended, isWhole) => {
      for (const { subject, written } of ended)
        take(
          written,
          evidenceFile(researchDimensions.find((name) => subjectOf(name) === subject)!),
        );
      if (!isWhole) return {};
      const stuck = stuckOf(ended);
      if (stuck !== undefined) return over(`the research is stuck: ${stuck}`);
      const problems = await gapOf("research");
      if (problems.length > 0) return sendBack("research", tries + 1, problems);
      await driver.move("research evidence passed", "research", "done", signal);
      return passed("decide");
    });
  };

  const decide = async (position: Position): Promise<Change> => {
    requireAnswers(position);
    if ((await enter("decide", "research")) === "done") return passed("over");
    const change = await write("decide", position, [decisionsFile, intentFile], () =>
      gapOf("intent", "decide"),
    );
    if (!isDone(change)) return change;
    await driver.move("decisions passed their check", "decide", "done", signal);
    log(`The goal ${goal.name} waits for a person's approval.`);
    return { ...change, ...passed("over") };
  };

  const { position, missing } = await start("intent", "inspect", {
    inspect,
    define,
    research,
    decide,
  });
  const { spentMs, jobs, questions, reason } = position;
  return { reason: missing ?? reason, questions: missing === null ? [] : questions, spentMs, jobs };
}
