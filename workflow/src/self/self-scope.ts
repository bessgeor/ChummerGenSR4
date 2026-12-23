import { parsePatch } from "../evals/benchmark.js";
import { unpublishable } from "../publication/tuning-evidence.js";
import type { Patch } from "../repair/patch.js";

const inFolder = (folder: string, names: string) => names.split(" ").map((name) => `workflow/src/${folder}/${name}.ts`);

/**
 * The files of its own code the loop may repair; every other is out of its reach, a new one too. Not listed is what decides
 * whether a fix, a case, an answer, a prompt, a thread or a repair is good, what counts as covered or different, which
 * model does what, what a job may touch, and what gets published. A file that starts to do so has to leave the list.
 */
export const repairableFiles: readonly string[] = [
  ...inFolder("agents", "claude-api-adapter fallback-agent-runner job-log pooled-agent-runner"),
  ...inFolder("diagnosis", "candidate-source cluster-diagnosis context diagnosis-document diagnosis-service job-folder quota-waiter source-snapshot"),
  ...inFolder("discovery", "character-facts discovery-context discovery-document discovery-graph discovery-jobs discovery-paths discovery-runner discovery-service discovery-state known-texts priors"),
  ...inFolder("fixes", "retrieval"),
  ...inFolder("graph", "checkpoint-database checkpointed-thread graph-ended"),
  ...inFolder("graph/stages", "diagnose-stage discovery-stage start-stage"),
  ...inFolder("host", "cpu-pool desktop-lane exclusive-lock interrupt-signal memory-gate pool prefix-lines rename-with-retry scratch-folder stray-apps"),
  ...inFolder("lanes", "agent-lane agent-protocol agent-watch host-lanes lane-conflict lane-pool remote-lane rider-dispatch"),
  ...inFolder("loop", "loop-control loop-monitor thread-pauses"),
  ...inFolder("store", "sqlite-store"),
];

/** The tests of a repair: new files, since the existing ones judge it. */
const newTest = /^workflow\/tests\/[a-z0-9-]+\.test\.ts$/;

/** The most lines a repair may add and remove. */
export const maximumLines = 400;

/** What a repair may import: the program's own files, Node's modules that reach no network, process or secret, and the packages for data and graphs. */
const allowedImport = /^(?:\.\.?\/[\w./-]+|node:(?:assert(?:\/strict)?|buffer|crypto|events|fs|fs\/promises|os|path|stream|string_decoder|test|timers|timers\/promises|url|util)|zod|@langchain\/[\w./-]+|better-sqlite3|@anthropic-ai\/sdk)$/;

/** What an added line may not hold: ways to the checkout, the environment, other processes, the network, code made from text, or around the compiler. */
const forbidden = /\bimport\.meta\b|\bprocess\s*(?:\?\.)?\s*\[|\bprocess\s*\??\.\s*(?:cwd|env|argv|binding|dlopen|exit|kill)\b|=\s*process\s*(?:[;,)]|$)|\/(?:host-runner|branch-git|pull-request-host)\.js\b|@ts-(?:ignore|nocheck|expect-error)|\beval\s*\(|\bFunction\s*\(|\bfetch\s*\(|\bWebSocket\b|\bglobalThis\b|\brequire\s*\(|\bcreateRequire\b/;

export function isNewTest(file: Patch["files"][number]): boolean {
  return file.change === "added" && newTest.test(file.path);
}

function brokenBy(file: Patch["files"][number], names: readonly string[]): string | null {
  if (file.binary) return `${file.path} holds a NUL byte`;
  if (isNewTest(file)) return unpublishable(file.path, names) === null ? null : `${file.path} names this machine or its user`;
  if (file.path.startsWith("workflow/tests/")) return `${file.path}: a repair may add tests in new files workflow/tests/<name>.test.ts, with a name of a-z, 0-9 and -, and change or remove none`;
  if (!repairableFiles.includes(file.path)) return `${file.path} is out of the loop's reach`;
  return file.change === "modified" ? null : `${file.path}: a repair may not add or delete it`;
}

/** The files of a change that it may not touch; the program puts them back, since a job cannot delete a file. */
export function outsideScope(patch: Patch): string[] {
  return [...patch.others, ...patch.files.filter((file) => brokenBy(file, []) !== null).map((file) => file.path)];
}

function brokenLine(line: string, names: readonly string[]): string | null {
  const text = line.trim();
  // In code `file:` names a value, and a backslash belongs to a pattern or an escape, unless a drive, a share or a link follows.
  const found = unpublishable(text.replace(/\bfile:(?!\/\/)/gi, "file ").replace(/\[[^\]\s]*\\\\[^\]\s]*\]/g, "[]").replace(/(["'`])\\\\\1/g, "''"), names);
  if (found !== null) return `an added line may not go into a public repository, ${found}: ${text}`;
  if (forbidden.test(text)) return `an added line uses what a repair may not: ${text}`;
  const imported = [...text.matchAll(/(?:^(?:import|export|\})[^"'`]*?\bfrom\s*|^import\s*|\bimport\s*\(\s*)(["'`])(.*?)\1/g)].map((match) => match[2]!);
  if (/\bimport\s*\(\s*[^"'\s]/.test(text) || imported.some((name) => !allowedImport.test(name))) return `an added line imports what a repair may not: ${text}`;
  return null;
}

/** Every rule a repair's change breaks; empty when it may be reviewed. `names` are those of the machine and its user. */
export function guardRepair(patch: Patch, names: readonly string[]): string[] {
  const broken = [...patch.others.map((path) => `${path} is no plain file`), ...patch.files.flatMap((file) => brokenBy(file, names) ?? [])];
  const tests = patch.files.filter(isNewTest);
  if (tests.length === 0) broken.push("no new test file workflow/tests/<name>.test.ts shows the failure");
  if (tests.length === patch.files.length) broken.push("the change repairs nothing");
  const lines = patch.added + patch.removed;
  if (lines > maximumLines) broken.push(`${lines} lines changed, more than ${maximumLines}`);
  const added = parsePatch(patch.text).flatMap((file) => file.hunks.flatMap((hunk) => hunk.added));
  return [...broken, ...added.flatMap((line) => brokenLine(line, names) ?? [])];
}
