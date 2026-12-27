import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import {
  developRound,
  newWork,
  sendBack,
  type Bench,
  type ChangeWork,
  type RoundRules,
} from "../src/repair/develop-review.js";
import type { FindingRules } from "../src/repair/open-findings.js";

const findings: FindingRules = {
  steps: ["rules", "review", "checks"],
  severalParts: ["checks"],
  standing: ["the request"],
};
const rules: RoundRules = {
  rounds: 9,
  refusals: Infinity,
  afterLastRefusal: "give-up",
  failedReview: "give-up",
  failedRound: "again",
  declinedRevision: "give-up",
  findings,
};
const also = "ALSO, unless you answered it since: ";
const earlier = ", in an earlier round:\n";

/** What the developer is told after each step in turn refused the change. */
function told(refusals: readonly (readonly [source: string, text: string])[], given = rules) {
  let work: ChangeWork = newWork;
  for (const [source, text] of refusals) {
    const next = sendBack(work, { source, text, folders: [] }, given);
    ok(next.to === "develop");
    work = next.work;
  }
  return work.feedback!.text.split("\n\n");
}

test("what a later step refused stays open while rounds end before that step", () => {
  const standing = `${also}the request`;
  deepStrictEqual(told([["review", "a bug"]]), ["a bug", standing]);
  deepStrictEqual(told([["checks", "a test fails"], ["review", "a bug"], ["rules", "too long"]]), [
    "too long",
    standing,
    `${also}review${earlier}a bug`,
    `${also}checks${earlier}a test fails`,
  ]);
});

test("a step that refuses the change shows that those before it passed", () => {
  const refused = [["rules", "too long"], ["review", "a bug"], ["checks", "a test fails"]] as const;
  deepStrictEqual(told(refused), ["a test fails", `${also}the request`]);
});

test("the last two findings stay open of a step with several parts, and one of any other", () => {
  const all = (step: string) => told([[step, "one"], [step, "two"], [step, "three"]]).slice(2);
  deepStrictEqual(all("checks"), [`${also}checks${earlier}two`]);
  deepStrictEqual(all("review"), []);
  deepStrictEqual(told([["checks", "one"], ["checks", "one"]]).slice(2), []);
});

test("a job that stopped closes nothing, and a loop without these rules is told the last alone", async () => {
  const start = sendBack(newWork, { source: "review", text: "a bug", folders: [] }, rules);
  ok(start.to === "develop");
  const left: ChangeWork[] = [];
  const bench: Bench<ChangeWork> = {
    develop: async (work) => ({ kind: "failed", work, reason: "timeout" }),
    review: () => Promise.reject(new Error("no review is due")),
    sentBack: (work) => void left.push(work),
  };
  const next = await developRound(bench, rules, start.work);
  ok(next.to === "develop");
  strictEqual(next.work.feedback!.source, "job");
  deepStrictEqual(next.work.feedback!.text.split("\n\n"), [
    "The job did not finish: timeout",
    `${also}the request`,
    `${also}review${earlier}a bug`,
  ]);
  // The loop learns what is open with the finding that ended the round.
  strictEqual(left[0]!.open!.latest.source, "job");
  const { findings: _findings, ...last } = rules;
  deepStrictEqual(told([["checks", "a test fails"], ["rules", "too long"]], last), ["too long"]);
});

test("the end of the rounds keeps everything that is open", () => {
  const work = { ...newWork, rounds: 9 };
  const end = sendBack(work, { source: "checks", text: "a test fails", folders: [] }, rules);
  ok(end.to === "give-up");
  deepStrictEqual(end.work.open!.refused, [{ source: "checks", text: "a test fails" }]);
});
