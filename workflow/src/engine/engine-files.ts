import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { GoalPlan, PlannedTest } from "../goal/goal-schemas.js";
import { engineRecords } from "./proofs.js";

const oneLine = (text: string) => text.trim().replace(/\s+/g, " ");

/** The text under a heading of the second level, without comments; empty when there is none. */
function section(text: string, heading: string): string {
  const found = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/^## /m)
    .find((part) => part.split("\n", 1)[0]!.trim() === heading);
  return found === undefined ? "" : found.slice(found.indexOf("\n") + 1);
}

/** The items of a list, each with the indented lines that go on with it, as one line. */
function items(text: string, mark: RegExp): string[] {
  const found: string[] = [];
  let isOpen = false;
  for (const line of text.split(/\r?\n/)) {
    if (mark.test(line)) {
      found.push(line.replace(mark, ""));
      isOpen = true;
    } else if (isOpen && /^\s+\S/.test(line)) found[found.length - 1] += ` ${line}`;
    else if (line.trim() !== "") isOpen = false;
  }
  return found.map(oneLine).filter((item) => item !== "None");
}
const numbered = (text: string) => items(text, /^\s?\d+\.\s+/);
const bullets = (text: string) => items(text, /^\s*- /);

/** One of GSD Path's task files, as far as the harness needs it. */
export type EngineTask = {
  readonly id: string;
  readonly title: string;
  readonly wave: number;
  readonly status: string;
  readonly deps: readonly string[];
  readonly acceptance: readonly string[];
  readonly interface: readonly string[];
  /** The intent's success criteria that it serves, such as `SC1`. */
  readonly serves: readonly string[];
  readonly files: readonly string[];
  /** Whether GSD Path added it to repair a wave. */
  readonly isRepair: boolean;
  readonly plan: GoalPlan;
};

/** The project of a test and its full name, in the field `tests` of a task's file. */
export const testEntry = ({ project, name }: PlannedTest) => `${project}#${name}`;
function readTest(entry: string): PlannedTest {
  const at = entry.lastIndexOf("#");
  if (at < 1) throw new Error(`A task names '${entry}' as a test, which is no project#name.`);
  return { project: entry.slice(0, at), name: entry.slice(at + 1) };
}

export function readTask(name: string, text: string): EngineTask {
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)?.[1];
  if (front === undefined) throw new Error(`The task file ${name} has no front matter.`);
  // A planner may keep the comments of GSD Path's template.
  const plain = (value: string) => {
    const quoted = /^(["'])(.*?)\1\s*(?:#.*)?$/.exec(value.trim());
    return quoted === null ? value.replace(/(?:^|\s)#.*$/, "").trim() : quoted[2]!;
  };
  const field = (key: string) => {
    const value = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(front)?.[1];
    return value === undefined ? "" : plain(value);
  };
  const list = (key: string) => {
    const inline = /^\[(.*)\]$/.exec(field(key))?.[1];
    const block = new RegExp(`^${key}:[ \\t]*(?:#.*)?\\r?\\n((?:[ \\t]*- .*\\r?\\n?)*)`, "m");
    const entries = inline?.split(",") ?? bullets(block.exec(front)?.[1] ?? "");
    return entries.map(plain).filter((entry) => entry !== "");
  };
  const findings = section(text, "Review findings");
  const approach = bullets(section(text, "Approach"));
  const acceptance = numbered(section(text, "Acceptance criteria"));
  const serves = bullets(section(text, "Intent coverage"));
  const files = list("files");
  const isRepair = /-fix-wave-\d+-cycle-\d+\.md$/.test(name);
  return {
    id: field("id"),
    title: field("title"),
    wave: Number(field("wave")),
    status: field("status"),
    deps: list("deps"),
    acceptance,
    interface: bullets(section(text, "Interface contract")),
    serves,
    files,
    isRepair,
    plan: {
      outcome: "task",
      reason: oneLine(section(text, "Context")),
      title: field("title"),
      instructions: isRepair ? bullets(findings) : approach,
      serves: [...serves],
      acceptance: [...acceptance],
      tests: list("tests").map(readTest),
      files,
      // What a repair has to reach is the combined result, which is measured as a whole.
      preparatory: isRepair || field("preparatory") === "true",
      cases: list("cases"),
      roadmap: [],
    },
  };
}

/** The tasks of the engine's project in the order of their numbers. */
export function readTasks(project: string): EngineTask[] {
  const folder = join(project, engineRecords, "tasks");
  if (!existsSync(folder)) throw new Error(`There are no tasks in ${folder}.`);
  return readdirSync(folder)
    .filter((name) => /^T\d+-.*\.md$/.test(name))
    .map((name) => readTask(name, readFileSync(join(folder, name), "utf8")))
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

const union = <T>(lists: readonly (readonly T[])[]) => [...new Set(lists.flat())];

/** What a task asks of the developer. A repair names no tests or cases: it has its sources'. */
export function planOf(tasks: readonly EngineTask[], id: string): GoalPlan {
  const task = tasks.find((item) => item.id === id);
  if (task === undefined) throw new Error(`The engine's project has no task ${id}.`);
  if (!task.isRepair) return task.plan;
  const sources = task.deps.map((name) => planOf(tasks, name));
  const named = sources.flatMap((plan) => plan.tests);
  const tests = new Map(named.map((test) => [testEntry(test), test]));
  return {
    ...task.plan,
    serves: union(sources.map((plan) => plan.serves)),
    cases: union(sources.map((plan) => plan.cases)),
    tests: [...tests.values()],
  };
}

/** The intent's success criteria, `SC1` first. */
export const successCriteria = (project: string): string[] =>
  numbered(
    section(
      readFileSync(join(project, engineRecords, "intent", "INTENT.md"), "utf8"),
      "Success criteria",
    ),
  );

/** How the plan wants a wave reviewed. GSD Path takes a wave without a word on it as `full`. */
export function reviewDepth(project: string, wave: number): string {
  const plan = readFileSync(join(project, engineRecords, "plan", "PLAN.md"), "utf8");
  const part = plan.split(/^## /m).find((text) => new RegExp(`^Wave ${wave}\\b`).test(text)) ?? "";
  return /^Review depth:[ \t]*(\S+)/m.exec(part)?.[1] ?? "full";
}

/** The phase of GSD Path that the project is in, such as `build`. */
export const enginePhase = (project: string): string | undefined =>
  /^phase:[ \t]*(\S+)/m.exec(
    readFileSync(join(project, engineRecords, "STATE.md"), "utf8"),
  )?.[1];
