import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { test } from "node:test";
import { SetupError } from "../src/host/setup-error.js";
import { describeFix, type FixEvidence } from "../src/publication/fix-evidence.js";
import type { GoalEvidence } from "../src/publication/goal-evidence.js";
import { branchFixes, publishFixes } from "../src/publication/fix-publication.js";
import { gateTimeoutMilliseconds } from "../src/publication/merge-once-passed.js";
import { gateState, gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { publishingRepository } from "./publication-fixtures.js";

const evidence: FixEvidence = {
  claim: "The header is old.", summary: "Sets it.", models: [{ step: "Wrote the change", model: "model-b" }], targets: ["a/b"], cases: 1, compared: 2, cleared: 0, leftovers: [],
};

/** The publishing repository of the fixes: `Chummer/`, a file of the workflow and the loop's branch. */
function publishing(options: { gate?: (commit: string) => GateState; stop?: () => boolean; evidence?: FixEvidence } = {}) {
  const repository = publishingRepository({ "Chummer/a.cs": "one\n", "Chummer/b.cs": "one\n", "workflow/x.ts": "one\n" }, options);
  const { git, gh, lines } = repository;
  const publish = (sleep: (milliseconds: number) => Promise<void> = repository.pass, use = gh) => publishFixes({
    git, host: gitHubHost(git, use), evidence: async () => options.evidence ?? evidence, sleep, stopRequested: options.stop ?? (() => false), now: repository.now, log: (line) => lines.push(line),
  });
  return { ...repository, publish };
}

const brief = (publication: Awaited<ReturnType<typeof publishFixes>>) => publication.fixes.map((fix) => `${fix.fix} ${fix.status}: ${fix.reason}`);

test("each fix becomes a pull request of its own on the default branch and is merged in order, without touching the checkout", async () => {
  const repository = publishing();
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  repository.commit({ "workflow/x.ts": "tuned\n" }, "Not a fix");
  repository.fix("wf-1/d-2", { "Chummer/b.cs": "two\n" });
  repository.onMain({ "workflow/y.ts": "else\n" });
  const head = repository.plain("rev-parse", "HEAD");
  const result = await repository.publish();
  deepStrictEqual([result.failure, brief(result)], [null, ["wf-1/d-1 merged: null", "wf-1/d-2 merged: null"]]);
  deepStrictEqual(repository.pulls.map((pull) => [pull.state, pull.branch, pull.title]), [["MERGED", "loop-fix/wf-1/d-1", "Loop fix d-1: Chummer/a.cs"], ["MERGED", "loop-fix/wf-1/d-2", "Loop fix d-2: Chummer/b.cs"]]);
  deepStrictEqual([repository.onDefault("Chummer/a.cs"), repository.onDefault("Chummer/b.cs"), repository.onDefault("workflow/x.ts"), repository.onDefault("workflow/y.ts")], ["two", "two", "one", "else"]);
  // The fix commit's own message holds a model's text.
  equal(repository.plain("log", "-1", "--format=%B", repository.pulls[0]!.headCommit), "Loop fix d-1: Chummer/a.cs\n\nLoop-Fix: wf-1/d-1\nChange-Origin: evolution");
  deepStrictEqual([repository.plain("rev-parse", "HEAD"), repository.plain("status", "--porcelain")], [head, ""]);
  // Published once: the pull requests are found again.
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: merged before", "wf-1/d-2 merged: merged before"]);
  equal(repository.pulls.length, 2);
});

const goal: GoalEvidence = {
  title: "A plain model", step: "Load it outside", areas: ["Core/", "tests/"], models: [], before: 9, after: 4, preparatory: false,
  change: { files: 2, added: 5, removed: 7 }, rounds: 2, style: ["The change keeps to every preference."],
};

test("a step toward a goal is published under its title, with the tests it may change, and nothing outside the goal's folders", async () => {
  const repository = publishing({ evidence: { ...evidence, claim: null, targets: [], goal } });
  repository.fix("wf-1/goal-1", { "Core/a.cs": "two\n", "tests/ModelTests.cs": "two\n" });
  repository.fix("wf-1/goal-2", { "workflow/x.ts": "two\n" });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/goal-1 merged: null", "wf-1/goal-2 not_merged: the fix changes workflow/x.ts, which the loop may not publish"]);
  deepStrictEqual(repository.pulls.map((pull) => [pull.title, pull.state]), [["Loop step: Load it outside", "MERGED"]]);
  const { body } = repository.pulls[0]!;
  ok(body.includes('A step toward the goal "A plain model".') && body.includes("had 9 uses of XML and window code before, and has 4 now"), body);
  ok(body.includes("2 rounds: 2 files, +5 -7 lines") && !body.includes("The fix was made for these captures"), body);
  // A fix of a discrepancy gets no more folders than before.
  const fixes = publishing({ evidence: { ...evidence, goal } });
  fixes.fix("wf-1/d-1", { "tests/ModelTests.cs": "two\n" });
  equal((await fixes.publish()).fixes[0]!.status, "not_merged");
});

test("a gate that fails leaves the pull request open and the later fix unpublished, and a later try merges both", async () => {
  let state: GateState = "failed";
  const repository = publishing({ gate: () => state });
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  repository.fix("wf-1/d-2", { "Chummer/b.cs": "two\n" });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 not_merged: CI's gate failed", "wf-1/d-2 not_merged: it was verified on top of wf-1/d-1, which is not merged"]);
  deepStrictEqual([repository.pulls.map((pull) => pull.state), repository.onDefault("Chummer/a.cs")], [["OPEN"], "one"]);
  state = "passed";
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: null", "wf-1/d-2 merged: null"]);
  equal(repository.pulls.length, 2);
});

test("the loop waits while CI runs, gives up after its limit, and an interruption while it waits is an error that a later try continues", async () => {
  let asked = 0;
  const waiting = publishing({ gate: () => (++asked < 3 ? "pending" : "passed") });
  waiting.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual([brief(await waiting.publish()), asked], [["wf-1/d-1 merged: null"], 3]);

  const stuck = publishing({ gate: () => "pending" });
  stuck.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  await rejects(stuck.publish(async (milliseconds) => {
    if (milliseconds > 0) throw new Error("interrupted");
  }), /interrupted/);
  deepStrictEqual(brief(await stuck.publish()), [`wf-1/d-1 not_merged: CI's gate did not pass within ${gateTimeoutMilliseconds / 60_000} minutes`]);
  deepStrictEqual([stuck.pulls.length, stuck.pulls[0]!.state], [1, "OPEN"]);
});

test("a branch pushed before the pull request was opened is used, and one that holds something else is not", async () => {
  const repository = publishing();
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  await rejects(repository.publish(undefined, (args) => {
    if (args[1] === "create") throw new Error("killed");
    return args[0] === "repo" ? JSON.stringify({ nameWithOwner: "o/r", defaultBranchRef: { name: "main" } }) : "[]";
  }), /killed/);
  equal(repository.pulls.length, 0);
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: null"]);

  const taken = publishing();
  taken.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  taken.plain("push", "-q", "origin", "main:refs/heads/loop-fix/wf-1/d-1");
  deepStrictEqual(brief(await taken.publish()), ["wf-1/d-1 not_merged: the branch loop-fix/wf-1/d-1 holds something else than the fix"]);
  equal(taken.pulls.length, 0);
});

test("a pull request whose branch somebody pushed to is not merged, also when they push while the loop waits", async () => {
  for (const early of [true, false]) {
    let state: GateState = early ? "failed" : "pending";
    const repository = publishing({ gate: () => state });
    repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
    const push = () => {
      repository.plain("fetch", "-q", "origin", "loop-fix/wf-1/d-1");
      repository.plain("switch", "-q", "--detach", "FETCH_HEAD");
      repository.commit({ "Chummer/c.cs": "sneaky\n" }, "Another change");
      repository.plain("push", "-q", "origin", "HEAD:refs/heads/loop-fix/wf-1/d-1");
      repository.plain("switch", "-q", "loop/x");
      state = "passed";
    };
    if (early) {
      await repository.publish();
      push();
    }
    deepStrictEqual(brief(await repository.publish(async (milliseconds) => {
      if (milliseconds > 0) push();
    })), [`wf-1/d-1 not_merged: ${early ? "its branch holds something else than the fix" : "its branch changed while the loop waited for CI"}`]);
    equal(repository.pulls[0]!.state, "OPEN");
  }
});

test("a fork's pull request that names the fix is ignored, and a closed one is neither reopened nor replaced", async () => {
  const repository = publishing();
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  const other = { number: 1, url: "https://example.test/o/r/pull/1", branch: "main", base: "main", headCommit: "f".repeat(40), body: describeFix("wf-1/d-1", evidence), mergeable: "MERGEABLE" as const };
  repository.pulls.push({ ...other, state: "MERGED", fork: true });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: null"]);

  const closed = publishing();
  closed.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  closed.pulls.push({ ...other, state: "CLOSED" });
  deepStrictEqual(brief(await closed.publish()), ["wf-1/d-1 not_merged: it was closed without a merge"]);
  equal(closed.pulls.length, 1);
});

test("a fix the default branch holds already counts as merged; one that conflicts or changes other files is not published", async () => {
  const held = publishing();
  held.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  held.onMain({ "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await held.publish()), ["wf-1/d-1 merged: main holds the change already"]);

  const beside = publishing();
  beside.commit({ "Chummer/a.cs": "1\n2\n3\n4\n5\n6\n7\n" }, "Longer");
  beside.plain("push", "-q", "origin", "HEAD:refs/heads/main");
  beside.fix("wf-1/d-1", { "Chummer/a.cs": "one\n2\n3\n4\n5\n6\n7\n" });
  beside.onMain({ "Chummer/a.cs": "1\n2\n3\n4\n5\n6\nseven\n" });
  deepStrictEqual([brief(await beside.publish()), beside.onDefault("Chummer/a.cs")], [["wf-1/d-1 merged: null"], "one\n2\n3\n4\n5\n6\nseven"]);

  const conflicting = publishing();
  conflicting.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  conflicting.onMain({ "Chummer/a.cs": "three\n" });
  deepStrictEqual(brief(await conflicting.publish()), ["wf-1/d-1 not_merged: the fix conflicts with main"]);

  const outside = publishing();
  outside.fix("wf-1/d-1", { "Chummer/a.cs": "two\n", "workflow/x.ts": "two\n", "fixes/d-1/proposal.md": "Fix\n" });
  deepStrictEqual(brief(await outside.publish()), ["wf-1/d-1 not_merged: the fix changes workflow/x.ts, which the loop may not publish"]);
  for (const repository of [held, conflicting, outside]) equal(repository.pulls.length, 0);
});

test("without fixes GitHub is not asked for pull requests; a detached HEAD, a CLI that fails and an answer that is no JSON are recorded", async () => {
  const quiet = publishing();
  deepStrictEqual(await quiet.publish(), { failure: null, fixes: [] });
  deepStrictEqual(quiet.calls, ["repo view"]);
  const broken = publishing();
  broken.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(await broken.publish(undefined, () => {
    throw new SetupError("gh repo view failed: not signed in");
  }), { failure: "gh repo view failed: not signed in", fixes: [] });
  ok((await broken.publish(undefined, () => "<html>")).failure !== null);
  broken.plain("switch", "-q", "--detach");
  match((await broken.publish()).failure!, /HEAD is detached/);
  match(broken.lines.at(-1)!, /NOT published/);
});

test("a reverted fix is not published, and one merged with another branch is", async () => {
  const reverted = publishing();
  reverted.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  reverted.plain("revert", "--no-edit", "-m1", "HEAD");
  reverted.fix("wf-1/d-2", { "Chummer/b.cs": "two\n" });
  deepStrictEqual([brief(await reverted.publish()), reverted.onDefault("Chummer/a.cs")], [["wf-1/d-2 merged: null"], "one"]);
  const undone = publishing();
  undone.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  undone.commit({ "Chummer/a.cs": "one\n" }, "Undo it by hand");
  deepStrictEqual(brief(await undone.publish()), []);

  // The fix's own commit reverted, and the file changed again since.
  const lines = (first: string, last: string) => `${first}\n2\n3\n4\n5\n6\n${last}\n`;
  const own = publishing();
  own.commit({ "Chummer/a.cs": lines("1", "7") }, "Longer");
  own.plain("push", "-q", "origin", "HEAD:refs/heads/main");
  own.fix("wf-1/d-1", { "Chummer/a.cs": lines("one", "7") });
  own.plain("revert", "--no-edit", "HEAD^2");
  own.fix("wf-1/d-2", { "Chummer/a.cs": lines("1", "seven") });
  deepStrictEqual([brief(await own.publish()), own.onDefault("Chummer/a.cs")], [["wf-1/d-2 merged: null"], lines("1", "seven").trim()]);
  // One of two fixes of one file undone by hand: only the other is published.
  const half = publishing();
  half.commit({ "Chummer/a.cs": lines("1", "7") }, "Longer");
  half.plain("push", "-q", "origin", "HEAD:refs/heads/main");
  half.fix("wf-1/d-1", { "Chummer/a.cs": lines("one", "7") });
  half.fix("wf-1/d-2", { "Chummer/a.cs": lines("one", "seven") });
  half.commit({ "Chummer/a.cs": lines("1", "seven") }, "Undo the first by hand");
  deepStrictEqual([brief(await half.publish()), half.onDefault("Chummer/a.cs")], [["wf-1/d-2 merged: null"], lines("1", "seven").trim()]);
  // Reverted, and that undone again: the branch has it.
  const again = publishing();
  again.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  again.plain("revert", "--no-edit", "-m1", "HEAD");
  again.plain("revert", "--no-edit", "HEAD");
  deepStrictEqual(brief(await again.publish()), ["wf-1/d-1 merged: null"]);
  // An earlier fix reverted after a later one: the later ones go on.
  const late = publishing();
  late.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  late.fix("wf-1/d-2", { "Chummer/b.cs": "two\n" });
  late.plain("revert", "--no-edit", "-m1", "HEAD^1");
  late.fix("wf-2/d-3", { "Core/c.cs": "two\n" });
  deepStrictEqual([brief(await late.publish()), late.onDefault("Chummer/a.cs")], [["wf-1/d-2 merged: null", "wf-2/d-3 merged: null"], "one"]);

  const joined = publishing();
  joined.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  joined.plain("branch", "-m", "loop/old");
  joined.plain("switch", "-q", "-c", "loop/x", "main");
  joined.plain("merge", "-q", "--no-ff", "-m", "Take the old loop's branch", "loop/old");
  joined.fix("wf-2/d-2", { "Chummer/b.cs": "two\n" });
  deepStrictEqual(brief(await joined.publish()), ["wf-1/d-1 merged: null", "wf-2/d-2 merged: null"]);
});

test("a fix verified with other changes to the app that the default branch lacks is not published until it has them", async () => {
  const repository = publishing();
  repository.commit({ "Core/c.cs": "new\n" }, "Somebody's change on the loop's branch");
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual([brief(await repository.publish()), repository.pulls.length], [["wf-1/d-1 not_merged: it was verified with changes to Core/c.cs that main lacks"], 0]);
  repository.onMain({ "Core/c.cs": "new\n" });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: null"]);
});

test("fixes that change the same line are published one after the other, also after somebody changed it on the default branch", async () => {
  const repository = publishing();
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  repository.fix("wf-1/d-2", { "Chummer/a.cs": "three\n" });
  repository.fix("wf-1/d-3", { "Chummer/b.cs": "two\n" });
  deepStrictEqual([brief(await repository.publish()), repository.onDefault("Chummer/a.cs")], [["wf-1/d-1 merged: null", "wf-1/d-2 merged: null", "wf-1/d-3 merged: null"], "three"]);
  repository.onMain({ "Chummer/a.cs": "four\n" });
  repository.fix("wf-2/d-4", { "Chummer/b.cs": "three\n" });
  deepStrictEqual(brief(await repository.publish()).at(-1), "wf-2/d-4 merged: null");
});

test("a fix verified without a change somebody reverted, or with a merge somebody resolved in another way, is not published", async () => {
  const reverted = publishing();
  reverted.commit({ "Core/c.cs": "new\n" }, "Somebody's change");
  reverted.plain("push", "-q", "origin", "HEAD:refs/heads/main");
  reverted.plain("revert", "--no-edit", "HEAD");
  reverted.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await reverted.publish()), ["wf-1/d-1 not_merged: it was verified with changes to Core/c.cs that main lacks"]);

  for (const resolution of ["resolved\n", "two\n"]) {
    const merged = publishing();
    merged.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
    await merged.publish();
    merged.onMain({ "Chummer/a.cs": "three\n" });
    throws(() => merged.plain("merge", "main"));
    merged.commit({ "Chummer/a.cs": resolution }, "Merge main");
    merged.fix("wf-2/d-2", { "Chummer/b.cs": "two\n" });
    deepStrictEqual(brief(await merged.publish()).at(-1), "wf-2/d-2 not_merged: it was verified with changes to Chummer/a.cs that main lacks");
  }
});

test("a copy of a fix's merge is not published and counts as somebody's change; somebody's changes may reach the default branch squashed", async () => {
  const picked = publishing();
  picked.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  picked.plain("branch", "-m", "loop/old");
  picked.plain("switch", "-q", "-c", "loop/x", "main");
  picked.plain("cherry-pick", "-m1", "loop/old");
  picked.fix("wf-2/d-2", { "Chummer/b.cs": "two\n" });
  deepStrictEqual([brief(await picked.publish()), picked.pulls.length], [["wf-2/d-2 not_merged: it was verified with changes to Chummer/a.cs that main lacks"], 0]);
  match(picked.lines[0]!, /^Fix wf-1\/d-1: not published; [0-9a-f]{40} is a copy/);

  const squashed = publishing();
  squashed.commit({ "Core/c.cs": "one\n" }, "First");
  squashed.commit({ "Core/c.cs": "two\n" }, "Second");
  squashed.onMain({ "Core/c.cs": "two\n" });
  squashed.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  squashed.fix("wf-1/d-2", { "Chummer/a.cs": "three\n" });
  deepStrictEqual(brief(await squashed.publish()), ["wf-1/d-1 merged: null", "wf-1/d-2 merged: null"]);

  // The branch took the default branch's change to the file; two fixes then change one line, and the default branch goes on.
  const text = (first: string, last: string) => `${first}\n2\n3\n4\n5\n6\n${last}\n`;
  const followed = publishing();
  followed.commit({ "Chummer/a.cs": text("1", "7") }, "Longer");
  followed.plain("push", "-q", "origin", "HEAD:refs/heads/main");
  followed.fix("wf-1/d-1", { "Chummer/a.cs": text("1", "x") });
  followed.onMain({ "Chummer/a.cs": text("one", "7") });
  followed.plain("merge", "-q", "--no-edit", "main");
  followed.fix("wf-1/d-2", { "Chummer/a.cs": text("one", "y") });
  followed.fix("wf-1/d-3", { "Chummer/a.cs": text("one", "z") });
  followed.onMain({ "Chummer/a.cs": text("eins", "7") });
  deepStrictEqual([brief(await followed.publish()), followed.onDefault("Chummer/a.cs")], [["wf-1/d-1 merged: null", "wf-1/d-2 merged: null", "wf-1/d-3 merged: null"], text("eins", "z").trim()]);
});

test("a fix whose change somebody had committed on the loop's branch is not said to be merged", async () => {
  const repository = publishing();
  repository.commit({ "Chummer/a.cs": "two\n" }, "Somebody's change");
  repository.plain("switch", "-q", "-c", "fix-branch", "main");
  repository.commit({ "Chummer/a.cs": "two\n" }, "Fix");
  repository.plain("switch", "-q", "loop/x");
  repository.plain("merge", "-q", "--no-ff", "-m", "Merge the fix\n\nMerged-Fix: wf-1/d-1", "fix-branch");
  deepStrictEqual([brief(await repository.publish()), repository.onDefault("Chummer/a.cs")], [[], "one"]);
});

test("a pull request pointed at another branch is not merged and does not count as merged", async () => {
  for (const state of ["OPEN", "MERGED"] as const) {
    const repository = publishing({ gate: () => "failed" });
    repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
    await repository.publish();
    repository.pulls[0] = { ...repository.pulls[0]!, state, base: "other" };
    deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 not_merged: its pull request is for the branch other"]);
  }
});

test("records that name a folder of the machine are not published", async () => {
  const repository = publishing();
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n", "fixes/d-1/fix.json": JSON.stringify({ run: "E:\\out\\runs" }) });
  deepStrictEqual([brief(await repository.publish()), repository.pulls.length], [["wf-1/d-1 not_merged: fixes/d-1/fix.json would publish a path of this machine"], 0]);
  const relative = publishing();
  relative.fix("wf-1/d-1", { "Chummer/a.cs": "two\n", "fixes/d-1/fix.json": JSON.stringify({ claim: "Chummer\\a.cs splits on '\\n'" }) });
  deepStrictEqual(brief(await relative.publish()), ["wf-1/d-1 merged: null"]);
});

test("a few failed answers of GitHub do not end the wait, a request to stop does", async () => {
  let asked = 0;
  const flaky = publishing({ gate: () => {
    if (++asked < 4) throw new SetupError("502");
    return "passed";
  } });
  flaky.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await flaky.publish()), ["wf-1/d-1 merged: null"]);
  const down = publishing({ gate: () => {
    throw new SetupError("502");
  } });
  down.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await down.publish()), ["wf-1/d-1 not_merged: 502"]);
  const stopped = publishing({ gate: () => "pending", stop: () => true });
  stopped.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await stopped.publish()), ["wf-1/d-1 not_merged: the loop was asked to stop while it waited for CI"]);
});

test("a trailer that names no fix is refused", () => {
  const repository = publishing();
  repository.fix("../x", { "Chummer/a.cs": "two\n" });
  throws(() => branchFixes(repository.git, "main", "loop/x"), /names no fix/);
});

test("the gate is the newest one GitHub Actions ran, and failed only once nothing of Actions runs", () => {
  let id = 0;
  const run = (conclusion: string | null, slug = "github-actions", name = "gate") => ({ id: ++id, name, status: conclusion === null ? "in_progress" : "completed", conclusion, app: { slug } });
  const state = (...runs: object[]) => gateState({ check_runs: runs });
  deepStrictEqual([state(), state(run("success")), state(run("success"), run(null)), state(run("cancelled")), state(run("skipped")), state(run("success", "other")), state(run("success", "github-actions", "build"))],
    ["pending", "passed", "pending", "failed", "failed", "pending", "pending"]);
  // A cancelled run leaves a failed gate; the run that replaced it gets its own at its end.
  deepStrictEqual([state(run("failure"), run("success")), state(run("failure"), run(null, "github-actions", "build")), state(run("success"), run(null, "github-actions", "build")), state(run("success"), run("failure"))], ["passed", "pending", "pending", "failed"]);
});

test("a fix that CI checked on an older source is checked again on top of what was merged meanwhile", async () => {
  const checked: string[] = [];
  let meanwhile: Record<string, string>[] = [{ "Core/c.cs": "theirs\n" }];
  let isRefused = true;
  const repository = publishing({ gate: (commit) => {
    if (checked.at(-1) !== commit) checked.push(commit);
    const change = meanwhile.shift();
    if (change !== undefined) repository.onMain(change);
    return checked.length === 2 && isRefused ? "failed" : "passed";
  } });
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 not_merged: CI's gate failed"]);
  equal(checked.length, 2);
  const [first, second] = checked;
  equal(repository.plain("log", "-1", "--format=%P", second!), `${first} ${repository.plain("rev-parse", "main")}`);
  deepStrictEqual([repository.plain("show", `${second}:Core/c.cs`), repository.plain("show", `${second}:Chummer/a.cs`)], ["theirs", "two"]);
  // The branch it made is still its own, and a change of the workflow asks for no further check.
  isRefused = false;
  meanwhile = [{ "workflow/y.ts": "else\n" }];
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 merged: null"]);
  equal(checked.length, 2);
  deepStrictEqual([repository.onDefault("Core/c.cs"), repository.onDefault("Chummer/a.cs"), repository.pulls.length], ["theirs", "two", 1]);
});

test("a fix is not merged when what was merged meanwhile conflicts with it", async () => {
  const changes: Record<string, string>[] = [{ "Chummer/a.cs": "theirs\n" }];
  const repository = publishing({ gate: () => {
    const change = changes.shift();
    if (change !== undefined) repository.onMain(change);
    return "passed";
  } });
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  deepStrictEqual(brief(await repository.publish()), ["wf-1/d-1 not_merged: the fix conflicts with main"]);
  equal(repository.onDefault("Chummer/a.cs"), "theirs");
});
