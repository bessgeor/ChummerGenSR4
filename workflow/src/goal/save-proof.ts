import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { ExecutionCoverageSchema } from "../../../contracts/generated/typescript/parity-execution-coverage.js";
import type { PlannedCase } from "../cases/case-plan.js";
import { writeScenarioCaseFile, type ScenarioEntry } from "../discovery/scenario-cases.js";
import { SetupError } from "../host/setup-error.js";
import type { RunOptions } from "../options/run-options.js";
import { readDocument } from "../steps/read-document.js";
import type { LevelCapture } from "../widening/level-capture.js";

/**
 * The scenario every test character is saved in: its name is edited, it is saved and opened
 * again.
 */
const scenario = "goal-saves";

const actions = [
  { type: "selectTab", name: "Character Info" },
  { type: "waitFor", label: "Description:" },
  { type: "setValue", control: "txtCharacterName", value: "Saved For The Goal" },
  { type: "saveReload" },
  { type: "capture", name: "saved" },
] as ScenarioEntry["actions"];

export type SavedSide = "canonical" | "candidate";

/** One saves run: its folder and, for each case, the character file both sides saved. */
export type SavesRun = {
  readonly runFolder: string;
  readonly cases: readonly { readonly name: string; readonly file: string }[];
};

/**
 * A run that did not save every character: whether only the candidate failed, which is then the
 * change's fault.
 */
export type LostSaves = {
  readonly runFolder: string;
  readonly candidateOnly: boolean;
  readonly reasons: readonly string[];
};

export function isLost(run: SavesRun | LostSaves): run is LostSaves {
  return "reasons" in run;
}

export type SavesRequest = {
  readonly label: string;
  readonly folder: string;
  readonly suite: readonly PlannedCase[];
  readonly executable: string;
  readonly options: RunOptions;
  readonly signal?: AbortSignal;
};

/** Saves every test character of the suite with the released app and the build, both live. */
export async function runSaves(
  capture: LevelCapture,
  request: SavesRequest,
): Promise<SavesRun | LostSaves> {
  const { suite, options } = request;
  // The cases without a scenario are the test characters, each once.
  const characters = suite.filter((item) => !item.name.includes("@"));
  if (characters.length === 0)
    throw new SetupError(`${request.label}: the suite has no test character.`);
  const caseFile = join(request.folder, "saves-cases.json");
  const { startupDelaySeconds, settleMilliseconds } = characters[0]!;
  writeScenarioCaseFile(
    caseFile,
    { startupDelaySeconds, settleMilliseconds },
    characters.map(({ fixturePath, mode }) => ({ fixturePath, mode, scenario, actions })),
  );
  const cases = characters.map((item) => ({
    name: `${item.name}@${scenario}`,
    file: item.characterFile,
  }));
  const { status, runFolder } = await capture({
    label: request.label,
    cases: cases.map((item) => item.name),
    captures: null,
    candidateExecutable: request.executable,
    options: { ...options, caseFile, canonicalCache: null },
    ...(request.signal === undefined ? {} : { signal: request.signal }),
  });
  const coverage = readDocument(join(runFolder, "coverage.json"), ExecutionCoverageSchema);
  const results = readDocument(join(runFolder, "results.json"), CaptureResultsSchema);
  if (status !== 2 && coverage.valid && results.results.length >= cases.length)
    return { runFolder, cases };
  const failed = coverage.cases.flatMap((item) =>
    item.sides
      .filter((side) => side.failures.length > 0 || side.startupFailure !== undefined)
      .map((side) => ({
        side: side.side as SavedSide,
        text: `${item.case}: ${side.startupFailure ?? JSON.stringify(side.failures)}`,
      })),
  );
  return {
    runFolder,
    candidateOnly: failed.length > 0 && failed.every((item) => item.side === "candidate"),
    reasons:
      failed.length > 0
        ? failed.map((item) => `${item.side} ${item.text}`)
        : coverage.invalidReasons,
  };
}

/** A path segment as the capture runner writes a case's folder. */
const segment = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");

function saved(run: SavesRun, item: SavesRun["cases"][number], side: SavedSide): string | null {
  const path = join(run.runFolder, "characters", segment(item.name), side, item.file);
  if (!existsSync(path)) return null;
  const bytes = readFileSync(path);
  const wide = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] !== 0 && bytes[1] === 0);
  return normalSave(bytes.toString(wide ? "utf16le" : "utf8"));
}

/**
 * A saved character with its generated IDs numbered in the order they appear, so two saves
 * compare.
 */
export function normalSave(text: string): string {
  const ids = new Map<string, string>();
  return text
    .replace(/^\ufeff/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, (id) => {
      const known = ids.get(id.toLowerCase()) ?? `id-${ids.size + 1}`;
      ids.set(id.toLowerCase(), known);
      return known;
    });
}

/** The first lines two saves differ in, to show the developer. */
function difference(expected: string, actual: string): string {
  const [left, right] = [expected.split("\n"), actual.split("\n")];
  let at = 0;
  while (at < left.length && left[at] === right[at]) at++;
  const show = (lines: string[]) =>
    lines
      .slice(Math.max(0, at - 1), at + 4)
      .join("\n")
      .slice(0, 600);
  return `line ${at + 1}, expected:\n${show(left)}\nbut saved:\n${show(right)}`;
}

/**
 * The characters the build saved otherwise than the released app did; a file that is missing
 * differs.
 */
export function differingSaves(run: SavesRun): { readonly name: string; readonly text: string }[] {
  return run.cases.flatMap((item) => {
    const expected = saved(run, item, "canonical");
    const actual = saved(run, item, "candidate");
    if (expected === null)
      throw new SetupError(`The released app saved no ${item.file} in ${run.runFolder}.`);
    if (actual === null) return [{ name: item.name, text: "the build saved no file" }];
    return expected === actual ? [] : [{ name: item.name, text: difference(expected, actual) }];
  });
}

/** Of the characters named, those the build saved otherwise than the accepted build did. */
export function changedSaves(
  run: SavesRun,
  accepted: SavesRun,
  names: readonly string[],
): string[] {
  return run.cases
    .filter(
      (item) =>
        names.includes(item.name) &&
        saved(run, item, "candidate") !== saved(accepted, item, "candidate"),
    )
    .map((item) => item.name);
}
