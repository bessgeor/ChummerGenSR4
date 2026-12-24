import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { caseName, type PlannedCase } from "../cases/case-plan.js";
import { fixtureReference } from "../discovery/scenario-cases.js";
import { readDocument } from "../steps/read-document.js";
import { differingShare, readPng } from "../widening/png-pixels.js";
import { trialCaptures, type Trial } from "./ability-prompts.js";

const scenario = "ability-trial";

/** Writes the case file of a trial, for the changed capture tool alone: this program does not know its actions. Returns the case's name. */
export function writeTrialCases(path: string, trial: Trial, cases: readonly PlannedCase[]): string {
  const from = cases.find((item) => item.name === trial.case)!;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({
    startupDelaySeconds: from.startupDelaySeconds, settleMilliseconds: from.settleMilliseconds, sequences: {}, buildActions: [], careerActions: [],
    characters: [{ path: fixtureReference(dirname(path), from.fixturePath), mode: from.mode, scenario, actions: trial.actions }],
  }, null, 2)}\n`);
  return caseName(from.mode, from.fixturePath, scenario);
}

// Read loosely: the change may have added fields to these files.
const CoverageSchema = z.looseObject({ valid: z.boolean(), invalidReasons: z.array(z.string()) });
const ResultsSchema = z.looseObject({
  results: z.array(z.looseObject({ capture: z.string(), passed: z.boolean(), canonicalCapture: z.string().optional(), candidateCapture: z.string().optional() })),
});

export type TrialResult = { readonly problem: string } | { readonly problem: null; /** The captures in which the two apps differ. */ readonly differing: readonly string[] };

/** Whether a trial's run shows the ability: every action succeeded on both apps, and the original app looks different after it. */
export function judgeTrial(run: { readonly status: number; readonly runFolder: string }): TrialResult {
  try {
    return judge(run);
  } catch (error) {
    // The changed tool wrote these files.
    return { problem: `The run's files cannot be read: ${(error as Error).message}` };
  }
}

function judge(run: { readonly status: number; readonly runFolder: string }): TrialResult {
  const coverage = readDocument(join(run.runFolder, "coverage.json"), CoverageSchema);
  if (run.status === 2 || !coverage.valid) return { problem: `An action of the trial failed in the real app: ${coverage.invalidReasons.join("; ") || `status ${run.status}`}` };
  const { results } = readDocument(join(run.runFolder, "results.json"), ResultsSchema);
  const images: string[] = [];
  for (const name of trialCaptures) {
    const row = results.find((item) => item.capture === name);
    if (row?.canonicalCapture === undefined || row.candidateCapture === undefined) return { problem: `The trial has no capture '${name}' of both apps.` };
    images.push(join(run.runFolder, row.canonicalCapture));
  }
  const [before, after] = images.map(readPng);
  if (differingShare(before!, after!) === 0) return { problem: "The original app looks the same in 'before' and 'after', so the trial does not show that the ability does anything a comparison sees." };
  return { problem: null, differing: results.filter((row) => !row.passed).map((row) => row.capture) };
}
