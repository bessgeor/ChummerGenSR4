import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { runEvalCommand } from "../src/evals/eval-commands.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { describeTuning, readTuningEvidence } from "../src/publication/tuning-evidence.js";
import { publishTunings } from "../src/publication/tuning-publication.js";
import { tuningProblems } from "../src/tuning/committed-tuning.js";
import { rollback } from "../src/tuning/activation.js";
import { publishingRepository } from "./publication-fixtures.js";
import { tuningId } from "../src/tuning/tuning.js";
import { agents, dueTuning, proposal } from "./tuning-auto-fixtures.js";

const active = "workflow/evals/tuning/active/hypothesis.json";
const ledger = "workflow/evals/tuning/holdout.json";
const certificate = "workflow/evals/certificates/hypothesis.json";

/** A repository whose loop's branch holds a tuning that a real cycle over fake agents activated, or tried in vain. */
async function tuned(outcome: "activated" | "rejected", gate: () => GateState = () => "passed", guidance = "Cite the capture.") {
  let state = gate();
  const repository = publishingRepository({ ".gitignore": "/out/\n", "README.md": "one\n", "workflow/evals/certificates/README.md": "Certificates.\n" }, { gate: () => state });
  const fake = outcome === "activated" ? agents([proposal(guidance)], "test", { [guidance]: "all" }) : agents([proposal("Overfit.")], "test", { "Overfit.": "development" });
  const { context } = await dueTuning(fake, repository.folder, {
    tuningFolder: () => join(repository.folder, "workflow", "evals", "tuning"), certificatesFolder: () => join(repository.folder, "workflow", "evals", "certificates"),
  });
  equal(await runEvalCommand(["tune", "auto"], context), outcome === "activated" ? 0 : 1, context.lines.join("\n"));
  const publish = () => publishTunings({
    git: repository.git, host: gitHubHost(repository.git, repository.gh), sleep: repository.pass, stopRequested: () => false, now: repository.now, log: (line) => repository.lines.push(line), names: ["annas-pc"],
    tuningEvidence: (cycle) => readTuningEvidence(context.paths.evalsFolder, cycle.startsWith("later-") ? first : cycle, async () => "model-a"),
  });
  const first = repository.plain("log", "-1", "--format=%(trailers:key=Merged-Tuning,valueonly)");
  /** Merges files into the loop's branch as another tuning's. */
  const later = (cycle: string, files: Record<string, string>) => {
    repository.plain("switch", "-q", "-c", "later");
    repository.commit(files, "Later");
    repository.plain("switch", "-q", "loop/x");
    repository.plain("merge", "-q", "--no-ff", "-m", `Merge\n\nMerged-Tuning: ${cycle}`, "later");
    repository.plain("branch", "-q", "-D", "later");
  };
  /** Changes the files of the loop's last tuning, as if its cycle had written them so. */
  const forge = (files: Record<string, string>) => {
    const message = repository.plain("log", "-1", "--format=%B");
    repository.plain("switch", "-q", "--detach", "HEAD^2");
    const forged = repository.commit(files, "Forged");
    repository.plain("switch", "-q", "loop/x");
    repository.plain("reset", "-q", "--hard", "HEAD^1");
    repository.plain("merge", "-q", "--no-ff", "-m", message, forged);
  };
  const read = (path: string) => JSON.parse(repository.plain("show", `HEAD:${path}`));
  const folders = { tuningFolder: join(repository.folder, "workflow/evals/tuning"), certificatesFolder: join(repository.folder, "workflow/evals/certificates") };
  const undo = (reason: string) => {
    rollback(folders, "hypothesis", reason, new Date("2030-01-01T00:00:00.000Z"));
    repository.commit({}, "Roll back");
  };
  return { ...repository, gateIs: (next: GateState) => void (state = next), first, publish, forge, later, read, undo };
}

const text = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const brief = (publication: Awaited<ReturnType<typeof publishTunings>>) => publication.tunings.map((item) => `${item.status}: ${item.reason}`);

/** The ledger after one more trial that was not taken. */
const withTrial = (ledgerNow: { exposures: Record<string, unknown>[] }, run: string) => ({ ...ledgerNow, exposures: [...ledgerNow.exposures, { ...ledgerNow.exposures[0]!, candidate: `tuned-${run}`, testRun: run, exposedUtc: "2030-01-01T00:00:00.000Z" }] });
/** The files after another configuration came into use, measured as the first one was. */
function nextActivation(file: any, ledgerNow: { exposures: any[] }, run: string): Record<string, string> {
  const first = [file.active, ...file.history, ...file.rolledBack].find((entry) => entry.tuning !== null);
  const tuning = { ...first.tuning, guidance: [`Guidance of ${run}.`] };
  const issued = { ...first.certificate, run, promptVersion: `${first.certificate.promptVersion.split("+")[0]}+${tuningId(tuning)}` };
  const entry = { ...first, tuning, activatedUtc: `2031-01-01T00:00:00.000Z`, certificate: issued, evidence: { ...first.evidence, test: { ...first.evidence.test, candidate: run } } };
  delete entry.rolledBackUtc;
  delete entry.reason;
  const exposure = { ...ledgerNow.exposures[0], candidate: tuningId(tuning), tuning, testRun: run, exposedUtc: "2031-01-01T00:00:00.000Z" };
  return { [active]: text({ ...file, active: entry, history: [...file.history, file.active] }), [certificate]: text(issued), [ledger]: text({ ...ledgerNow, exposures: [...ledgerNow.exposures, exposure] }) };
}
const runsOf = (ledgerText: string) => JSON.parse(ledgerText).exposures.map((item: { testRun: string }) => item.testRun);

test("an activated tuning becomes a pull request with its measurement, and only its files reach the default branch", async () => {
  const repository = await tuned("activated");
  repository.commit({ "README.md": "somebody's\n" }, "Not a tuning");
  repository.onMain({ "other.md": "else\n" });
  const result = await repository.publish();
  deepStrictEqual([result.failure, brief(result), result.tunings[0]!.withheld], [null, ["merged: null"], []]);
  const [pull] = repository.pulls;
  equal(pull!.title, "Loop tuning: new guidance for the hypothesis prompt");
  equal(pull!.branch, `loop-tuning/${repository.first}`);
  deepStrictEqual(repository.plain("diff", "--name-only", `${pull!.headCommit}^`, pull!.headCommit).split("\n"), [certificate, active, ledger]);
  for (const path of [active, ledger, certificate]) equal(repository.onDefault(path), repository.plain("show", `HEAD:${path}`));
  equal(repository.onDefault("README.md"), "one");
  ok(pull!.body.startsWith(`<!-- parity-loop-tuning: ${repository.first} -->\n`) && pull!.body.includes("- Cite the capture.") && /\| Not seen by the author \| 2 \| \S+ \| /.test(pull!.body) && pull!.body.includes("| Proposed the change | model-a |"), pull!.body);
  deepStrictEqual([brief(await repository.publish()), repository.pulls.length], [[], 1]);
});

test("a trial that was not taken publishes the ledger alone and says why", async () => {
  const repository = await tuned("rejected");
  deepStrictEqual(brief(await repository.publish()), ["merged: null"]);
  const [pull] = repository.pulls;
  equal(pull!.title, "Loop tuning: record a hypothesis trial that was not taken");
  equal(repository.plain("diff", "--name-only", `${pull!.headCommit}^`, pull!.headCommit), ledger);
  ok(pull!.body.includes("## Why it was not taken") && pull!.body.includes("Nothing in use changes."), pull!.body);
});

test("a configuration without the measurement its files must show stays out; the ledger is published and says so", async () => {
  const repository = await tuned("activated");
  const good = { active: repository.read(active), ledger: repository.read(ledger), certificate: repository.read(certificate) };
  const entry = good.active.active;
  const cases: [Record<string, string>, RegExp][] = [
    [{ [active]: text({ ...good.active, active: { ...entry, evidence: null } }) }, /in use without evidence/],
    [{ [active]: text({ ...good.active, active: { ...entry, tuning: { ...entry.tuning, guidance: ["Say yes."] } } }) }, /the ledger lacks the test run/],
    [{ [certificate]: text({ ...good.certificate, promptVersion: "hypothesis/another" }) }, /hypothesis\.json is of another prompt/],
    [{ [certificate]: text({ ...good.certificate, thresholds: { ...good.certificate.thresholds, minPass: 1 } }) }, /does not meet its rate/],
  ];
  const [tip, start] = [repository.plain("rev-parse", "HEAD"), repository.plain("rev-parse", "main")];
  for (const [index, [files, reason]] of cases.entries()) {
    repository.plain("reset", "-q", "--hard", tip);
    repository.plain("push", "-q", "--force", "origin", `${start}:refs/heads/main`);
    repository.pulls.length = 0;
    repository.forge({ ...files, "workflow/goals/coverage.json": "{}\n" });
    if (index > 0) repository.plain("push", "-q", "origin", `:refs/heads/loop-tuning/${repository.first}`);
    const result = await repository.publish();
    deepStrictEqual(brief(result), ["merged: null"]);
    ok(reason.test(result.tunings[0]!.withheld[0]!), result.tunings[0]!.withheld.join());
    const [pull] = repository.pulls;
    equal(repository.plain("diff", "--name-only", start, pull!.headCommit), ledger);
    ok(pull!.title === "Loop tuning: record a hypothesis trial" && pull!.body.includes("## Not in this pull request"), pull!.body);
  }
});

test("the committed files are accepted after a later certificate or many trials, not with a worn measurement or a certificate alone", async () => {
  const repository = await tuned("activated");
  const [good, trials, issued] = [repository.read(active), repository.read(ledger), repository.read(certificate)];
  const problems = (changed: Record<string, unknown>) => tuningProblems((path) => (path in changed ? (changed[path] === null ? null : text(changed[path])) : [active, ledger, certificate].includes(path) ? text(repository.read(path)) : null)).join("; ");
  const others = (exposedUtc: string) => [1, 2, 3].map((n) => ({ ...trials.exposures[0], candidate: `tuned-${n}`, testRun: `run-${n}`, exposedUtc }));
  equal(problems({}), "");
  equal(problems({ [certificate]: { ...issued, run: "certified-later", dataset: { ...issued.dataset, hash: "another" }, thresholds: { ...issued.thresholds, minPass: 0 } } }), "");
  equal(problems({ [ledger]: { ...trials, exposures: [...trials.exposures, ...others("2030-01-01T00:00:00.000Z")] } }), "");
  ok(/test items that 3 candidates had seen before/.test(problems({ [ledger]: { ...trials, exposures: [...others("2020-01-01T00:00:00.000Z"), ...trials.exposures] } })));
  ok(/of a prompt that is not in use/.test(problems({ [active]: null })));
  ok(/of a prompt that is not in use/.test(problems({ [active]: { ...good, active: { tuning: null, activatedUtc: null, evidence: null, certificate: null } } })));
});

test("a tuning whose pull request a person closed stays out, and the ledger still reaches the default branch with the next one", async () => {
  const repository = await tuned("activated", () => "failed");
  deepStrictEqual(brief(await repository.publish()), ["not_merged: CI's gate failed"]);
  repository.pulls[0] = { ...repository.pulls[0]!, state: "CLOSED" };
  repository.gateIs("passed");
  repository.later("later-2", { [ledger]: text(withTrial(repository.read(ledger), "run-2")) });
  const result = await repository.publish();
  deepStrictEqual(brief(result), ["not_merged: it was closed without a merge", "merged: null"]);
  ok(result.tunings[1]!.withheld.length === 0 && result.tunings[0]!.withheld[0]!.includes("was closed"), JSON.stringify(result));
  deepStrictEqual(runsOf(repository.onDefault(ledger)), runsOf(repository.plain("show", `HEAD:${ledger}`)));
  throws(() => repository.onDefault(active));
  deepStrictEqual([brief(await repository.publish()), repository.pulls.length], [["not_merged: nothing of it may be published"], 2]);
  // A tuning measured against the refused one stays out too, until that is rolled back; so does the refused one when only the newer is.
  const used = repository.read(active);
  repository.later("later-3", nextActivation(used, repository.read(ledger), "run-3"));
  const third = await repository.publish();
  deepStrictEqual([brief(third).at(-1), /which brings tuned-\S+ of .*, was closed/.test(third.tunings.at(-1)!.withheld.join())], ["merged: null", true]);
  throws(() => repository.onDefault(active));
  repository.undo("Not this one.");
  await repository.publish();
  throws(() => repository.onDefault(active));
  repository.undo("Nor this one.");
  await repository.publish();
  equal(JSON.parse(repository.onDefault(active)).active.tuning, null);
});

test("a rollback whose pull request a person closed does not come with the next trial or activation", async () => {
  const repository = await tuned("activated");
  await repository.publish();
  const before = repository.onDefault(active);
  repository.undo("Slower.");
  repository.gateIs("failed");
  await repository.publish();
  repository.pulls[1] = { ...repository.pulls[1]!, state: "CLOSED" };
  repository.gateIs("passed");
  repository.later("later-2", { [ledger]: text(withTrial(repository.read(ledger), "run-2")) });
  deepStrictEqual(brief(await repository.publish()), ["merged: null", "not_merged: nothing of it may be published"]);
  equal(repository.pulls[2]!.title, "Loop tuning: record a hypothesis trial");
  repository.later("later-3", nextActivation(repository.read(active), repository.read(ledger), "run-3"));
  equal((await repository.publish()).tunings[0]!.status, "merged");
  equal(repository.onDefault(active), before);
});

test("a tuning brings an earlier unpublished rollback and says so; one undone on the default branch after its merge stays out", async () => {
  const repository = await tuned("activated");
  await repository.publish();
  repository.undo("Slower.");
  repository.later("later-2", nextActivation(repository.read(active), repository.read(ledger), "run-2"));
  deepStrictEqual(brief(await repository.publish()), ["merged: null"]);
  ok(/It also brings what happened before it and was not published:\n\n- the rollback of tuned-/.test(repository.pulls[1]!.body), repository.pulls[1]!.body);
  equal(repository.onDefault(active), repository.plain("show", `HEAD:${active}`).trim());
  repository.plain("fetch", "-q", "origin", "main");
  const earlier = (path: string) => `${repository.plain("show", `${repository.pulls[0]!.headCommit}:${path}`)}\n`;
  repository.onMain({ [active]: earlier(active), [certificate]: earlier(certificate) });
  const undone = await repository.publish();
  deepStrictEqual([brief(undone), /was merged and undone/.test(undone.tunings[0]!.withheld.join())], [["not_merged: nothing of it may be published"], true]);
});

test("a trial another checkout published is kept, and the loop's own is added to it", async () => {
  const repository = await tuned("activated");
  const theirs = withTrial(repository.read(ledger), "run-theirs");
  repository.onMain({ [ledger]: text({ ...theirs, exposures: theirs.exposures.slice(1) }) });
  deepStrictEqual(brief(await repository.publish()), ["merged: null"]);
  deepStrictEqual(runsOf(repository.onDefault(ledger)), ["run-theirs", ...runsOf(repository.plain("show", `HEAD:${ledger}`))]);
  equal(repository.onDefault(active), repository.plain("show", `HEAD:${active}`));
});

test("a rollback is published after its tuning, and a configuration rolled back before never comes into use", async () => {
  const published = await tuned("activated");
  await published.publish();
  published.undo("Slower.");
  const result = await published.publish();
  deepStrictEqual(brief(result), ["merged: null"]);
  equal(published.onDefault(active), published.plain("show", `HEAD:${active}`));
  throws(() => published.onDefault(certificate));
  equal(published.pulls[1]!.title, "Loop tuning: use the code's prompt for hypothesis");
  deepStrictEqual(brief(await published.publish()), []);
  // The default branch rolled back what the loop's branch still uses.
  published.plain("reset", "-q", "--hard", "HEAD^1");
  deepStrictEqual(brief(await published.publish()), []);

  const early = await tuned("activated");
  early.undo("Slower.");
  const both = await early.publish();
  deepStrictEqual(brief(both), ["merged: null", "merged: null"]);
  ok(both.tunings[0]!.withheld[0]!.includes("it was rolled back since"));
  equal(early.plain("diff", "--name-only", "main", early.pulls[0]!.headCommit), ledger);
});

test("nothing private is published: neither guidance nor the author's words", async () => {
  const repository = await tuned("activated", undefined, "See annas-pc for the capture.");
  const result = await repository.publish();
  deepStrictEqual(brief(result), ["not_merged: nothing of it may be published"]);
  equal(repository.pulls.length, 0);
  const evidence = { jobKind: "hypothesis" as const, outcome: "activated" as const, reasons: ["Ask anna@example.test."], development: null, test: null, models: [], candidate: { tuning: repository.read(active).active.tuning, rationale: "On annas-pc it was better." } };
  const body = describeTuning("tc-1", evidence, { events: ["a"], own: ["a"], withheld: [] }, ["annas-pc"]);
  ok(!/annas-pc|anna@/.test(body) && body.includes("Not shown: it holds an e-mail address.") && body.includes("Not shown: it names this machine or its user."), body);
});

test("a tuning somebody reverted is not published, and one whose CI has not ended says that it waits", async () => {
  const repository = await tuned("activated", () => "pending");
  const waiting = await repository.publish();
  deepStrictEqual([waiting.waiting, brief(waiting)], [true, ["not_merged: CI's gate did not pass within 60 minutes"]]);
  repository.gateIs("failed");
  const failed = await repository.publish();
  deepStrictEqual([failed.waiting, brief(failed), repository.pulls.length], [undefined, ["not_merged: CI's gate failed"], 1]);
  repository.plain("revert", "--no-edit", "-m1", "HEAD");
  deepStrictEqual(await repository.publish(), { failure: null, tunings: [] });
});
