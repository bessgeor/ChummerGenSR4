import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import {
  developRound,
  newWork,
  reviewRound,
  runRounds,
  type Bench,
  type ChangeWork,
  type DeveloperAnswer,
  type JobEnd,
  type RoundRules,
} from "../src/repair/develop-review.js";
import type { ReviewOutput } from "../src/repair/review.js";

/** The rules of the two loops, which differ on every point but the number of refusals. */
const fix: RoundRules = {
  rounds: Infinity,
  refusals: 2,
  afterLastRefusal: "one-more-round",
  failedReview: "pass",
  failedRound: "give-up",
  declinedRevision: "pass",
};
const goal: RoundRules = {
  rounds: 3,
  refusals: 2,
  afterLastRefusal: "give-up",
  failedReview: "give-up",
  failedRound: "again",
  declinedRevision: "give-up",
};

const written = { made: true, moved: true, changed: true, reason: "done", summary: "a change" };
const approve: ReviewOutput = { verdict: "approve", findings: [], summary: "good" };
const revise = (finding: string): ReviewOutput => ({
  verdict: "revise",
  findings: [finding],
  summary: "not yet",
});

/** An answer, a failure's reason, or null for a job that was held. */
type Script<A> = readonly (A | string | null)[];

function scripted(develop: Script<DeveloperAnswer>, review: Script<ReviewOutput> = []) {
  const jobs: string[] = [];
  const next = <A>(name: string, script: Script<A>) => {
    let at = 0;
    return async (work: ChangeWork): Promise<JobEnd<ChangeWork, A>> => {
      jobs.push(name);
      ok(at < script.length, `an unexpected ${name}`);
      const end = script[at++]!;
      if (end === null) return { kind: "held" };
      return typeof end === "string"
        ? { kind: "failed", work, reason: end }
        : { kind: "answered", work, answer: end };
    };
  };
  const bench: Bench<ChangeWork> = {
    develop: next("develop", develop),
    review: next("review", review),
    sentBack: (_, source) => jobs.push(`back: ${source}`),
  };
  return { bench, jobs };
}

/** A loop without checks of its own reviews right after the developer. */
const unchecking = (answer: DeveloperAnswer): DeveloperAnswer => ({ ...answer, moved: false });
const checked: ChangeWork = { ...newWork, rounds: 1, summary: "a change" };

test("an approved change passes after one round", async () => {
  const { bench, jobs } = scripted([written], [approve]);
  const end = await runRounds(bench, fix, newWork);
  strictEqual(end.to, "pass");
  deepStrictEqual(jobs, ["develop", "review"]);
});

test("a finding goes to the developer, and its reply to the next review", async () => {
  const { bench, jobs } = scripted([{ ...written, reason: "fixed it" }], [revise("a bug")]);
  const back = await reviewRound(bench, goal, checked);
  ok(back.to === "develop");
  deepStrictEqual(back.work.feedback, { source: "review", text: "- a bug", folders: [] });
  const again = await developRound(bench, goal, back.work);
  ok(again.to === "check");
  strictEqual(again.work.reply, "fixed it");
  strictEqual(again.work.rounds, 2);
  deepStrictEqual(jobs, ["review", "back: review", "develop"]);
});

test("the last refusal ends in one unreviewed round, or in giving up", async () => {
  const script = () => scripted([written, written, written], [revise("one"), revise("two")]);
  const kept = script();
  strictEqual((await runRounds(kept.bench, fix, newWork)).to, "pass");
  deepStrictEqual(
    kept.jobs.filter((job) => !job.startsWith("back")),
    ["develop", "review", "develop", "review", "develop"],
  );
  const given = script();
  const end = await runRounds(given.bench, goal, newWork);
  ok(end.to === "give-up");
  strictEqual(end.stage, "review");
  strictEqual(end.reason, "2 reviews asked for changes; the last: two");
});

test("a change that nobody reviews passes after its round", async () => {
  const { bench, jobs } = scripted([written]);
  strictEqual((await runRounds(bench, { ...fix, refusals: 0 }, newWork)).to, "pass");
  deepStrictEqual(jobs, ["develop"]);
});

test("a failed review lets the change pass, or gives it up", async () => {
  strictEqual((await reviewRound(scripted([], ["crash"]).bench, fix, checked)).to, "pass");
  const end = await reviewRound(scripted([], ["crash"]).bench, goal, checked);
  ok(end.to === "give-up");
  deepStrictEqual([end.stage, end.reason], ["job", "the review failed: crash"]);
});

test("a failed round gives up, or the next one is told what is still open", async () => {
  const end = await developRound(scripted(["crash"]).bench, fix, newWork);
  ok(end.to === "give-up");
  deepStrictEqual([end.stage, end.reason], ["job", "crash"]);
  const feedback = { source: "build", text: "it does not build", folders: ["logs"] };
  const { bench } = scripted(["crash", "again"]);
  const once = await developRound(bench, goal, { ...checked, feedback });
  ok(once.to === "develop");
  const twice = await developRound(bench, { ...goal, rounds: 4 }, once.work);
  ok(twice.to === "develop");
  strictEqual(twice.work.feedback!.source, "build");
  deepStrictEqual(twice.work.feedback!.folders, ["logs"]);
  // The note about the stopped job replaces the earlier one.
  ok(twice.work.feedback!.text.startsWith("it does not build\n\n[The last job"));
  ok(twice.work.feedback!.text.endsWith("It stopped with: again"));
});

test("a declined revision may keep the change, a declined task may not", async () => {
  const declined = { ...written, made: false, reason: "cannot" };
  const back = { ...checked, feedback: { source: "review", text: "- a bug", folders: [] } };
  strictEqual((await developRound(scripted([declined]).bench, fix, back)).to, "pass");
  strictEqual((await developRound(scripted([declined]).bench, goal, back)).to, "give-up");
  strictEqual((await developRound(scripted([declined]).bench, fix, newWork)).to, "give-up");
});

test("only a reviewer may be answered without a change", async () => {
  const same = unchecking(written);
  const told = (source: string) => ({
    ...checked,
    feedback: { source, text: "a finding", folders: [] },
  });
  strictEqual((await developRound(scripted([same]).bench, goal, told("review"))).to, "review");
  strictEqual((await developRound(scripted([same]).bench, goal, told("job"))).to, "check");
  const end = await developRound(scripted([same]).bench, goal, told("build"));
  ok(end.to === "give-up");
  strictEqual(end.stage, "build");
  const nothing = await developRound(
    scripted([{ ...same, changed: false }]).bench,
    goal,
    newWork,
  );
  ok(nothing.to === "give-up");
  strictEqual(nothing.reason, "the developer changed nothing");
});

test("the rounds end the work, and a held job changes nothing", async () => {
  const end = await reviewRound(scripted([], [revise("a bug")]).bench, goal, {
    ...checked,
    rounds: 3,
  });
  ok(end.to === "give-up");
  strictEqual(end.reason, "after 3 rounds: - a bug");
  deepStrictEqual(await developRound(scripted([null]).bench, goal, newWork), { to: "held" });
  deepStrictEqual(await reviewRound(scripted([], [null]).bench, goal, checked), { to: "held" });
});
