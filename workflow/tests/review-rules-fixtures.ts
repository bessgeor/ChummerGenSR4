import { deepStrictEqual, ok } from "node:assert/strict";
import type { ReviewRule } from "../src/repair/review-rules.js";

const rule = (says: string, ...files: string[]): ReviewRule => ({ says, files, lasts: true });

/** Rules of goals: about files the fixtures' changes touch, and about files beside them. */
export const fixtureRules: readonly ReviewRule[] = [
  rule("The app rule.", "Core/", "Chummer/frmCreate.cs"),
  rule("The app's other rule.", "Chummer/frmOther.cs"),
  rule("The program rule.", "workflow/src/", "parity/src/Parity.Capture/"),
  rule("The program's other rule.", "contracts/schemas/other.schema.json"),
];

const all = fixtureRules.map(({ says }) => says);

/** Holds the prompts of all `kind` jobs to the rules that `shown` lists. */
export function showsRules(
  calls: readonly { readonly kind: string; readonly prompt: string }[],
  kind: string,
  shown: readonly string[],
): void {
  const prompts = calls.filter((call) => call.kind === kind).map((call) => call.prompt);
  deepStrictEqual(
    prompts.map((prompt) => all.filter((says) => prompt.includes(says))),
    prompts.map(() => shown),
  );
  ok(prompts.length > 0, `no ${kind} job ran`);
}
