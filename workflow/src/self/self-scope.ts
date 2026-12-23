import type { Patch } from "../repair/patch.js";
import { namesOne, privateText } from "../publication/private-text.js";

/** The folders of its own code the loop may repair. */
export const repairableFolders = [
  "agents", "dashboard", "diagnosis", "discovery", "fixes", "graph", "host", "lanes", "loop", "store",
].map((folder) => `workflow/src/${folder}/`);

/**
 * What it may not change in them: what decides whether a fix, a case, a prompt or a repair is good,
 * which model does what, what a job may touch, and which secrets it gets. Every folder that is not
 * in `repairableFolders` is out of reach too: grading, tuning, repair and its checks, widening,
 * triage, capture and compare, coverage, goals, publishing, the loop driver and this module, and
 * all outside `workflow/src/`, such as CI, the parity tools, the packages and the existing tests.
 */
export const outOfReach: readonly string[] = [
  "agents/agent-settings.ts", "agents/child-environment.ts", "agents/claude-adapter.ts",
  "agents/claude-api-tools.ts", "agents/codex-adapter.ts",
  "diagnosis/check.ts", "diagnosis/check-capture.ts", "diagnosis/prompts.ts",
  "discovery/attempts.ts", "discovery/attempts-document.ts", "discovery/proof.ts",
  "discovery/prompts.ts", "discovery/registry.ts", "discovery/registry-document.ts",
  "discovery/scenario-cases.ts",
  "graph/stages/conclude-stage.ts", "graph/stages/goal-stage.ts", "graph/stages/widen-stage.ts",
  "loop/coverage-record.ts", "loop/disposition.ts", "loop/outcome.ts",
].map((path) => `workflow/src/${path}`);

/** The tests of a repair: new files, since the existing ones judge it. */
const newTest = /^workflow\/tests\/[a-z0-9-]+\.test\.ts$/;

/** The most lines a repair may add and remove. */
export const maximumLines = 400;

export function isNewTest(file: Patch["files"][number]): boolean {
  return file.change === "added" && newTest.test(file.path);
}

function brokenFor(file: Patch["files"][number]): string[] {
  if (isNewTest(file)) return [];
  if (file.path.startsWith("workflow/tests/")) {
    return [`${file.path}: a repair may add tests in new files, and change or remove none`];
  }
  if (
    !repairableFolders.some((folder) => file.path.startsWith(folder)) ||
    outOfReach.some((path) => path.toLowerCase() === file.path.toLowerCase()) ||
    !/\.tsx?$/.test(file.path)
  ) {
    return [`${file.path} is out of the loop's reach`];
  }
  return file.change === "deleted" ? [`${file.path}: a repair may delete no file`] : [];
}

/** Every rule a repair's change breaks; empty when it may be reviewed. `names` are the machine's. */
export function guardRepair(patch: Patch, names: readonly string[]): string[] {
  const broken = patch.others.map((path) => `${path} is neither a file nor a folder`);
  for (const file of patch.files) {
    broken.push(...brokenFor(file));
    if (file.binary) broken.push(`${file.path} holds a NUL byte`);
  }
  const tests = patch.files.filter(isNewTest);
  if (tests.length === 0) broken.push("no new test file workflow/tests/<name>.test.ts shows the failure");
  if (tests.length === patch.files.length) broken.push("the change repairs nothing");
  const lines = patch.added + patch.removed;
  if (lines > maximumLines) broken.push(`${lines} lines changed, more than ${maximumLines}`);
  for (const line of patch.text.split("\n")) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const text = line.slice(1).trim();
    const found = privateText(text) ?? (namesOne(text, names) ? "the name of this machine or its user" : null);
    if (found !== null) broken.push(`an added line holds ${found}, which a public repository must not get: ${text}`);
    if (/\bimport\.meta\b|\bprocess\.cwd\(/.test(text)) broken.push(`an added line locates the checkout: ${text}`);
    if (/@ts-(?:ignore|nocheck|expect-error)|\bprocess\.env\b|node:child_process|\beval\(/.test(text)) {
      broken.push(`an added line uses what a repair may not: ${text}`);
    }
  }
  return broken;
}
