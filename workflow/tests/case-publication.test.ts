import { deepStrictEqual, equal, match, ok, rejects } from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readAttempts, writeAttempts } from "../src/discovery/attempts.js";
import type { AttemptOutcome } from "../src/discovery/attempts-document.js";
import { admit, documentText, emptyRegistry, readRegistry, renderCaseFile, registryPaths, writeRegistry } from "../src/discovery/registry.js";
import type { RegistryEntry, ScenarioAction } from "../src/discovery/registry-document.js";
import { actionsSha256 } from "../src/discovery/scenario-cases.js";
import { SetupError } from "../src/host/setup-error.js";
import { publishCases } from "../src/publication/case-publication.js";
import { gateTimeoutMilliseconds } from "../src/publication/merge-once-passed.js";
import { publishChanges } from "../src/publication/publish-changes.js";
import { PublicationSchema } from "../src/publication/publication-document.js";
import { privateText } from "../src/publication/private-text.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { publishingRepository } from "./publication-fixtures.js";

const source = "a".repeat(64);
const minute = (value: number) => `2026-12-23T10:${String(value).padStart(2, "0")}:00.000Z`;

/** A case the discovery `thread` admitted at `at` minutes past ten. */
function entry(scenario: string, thread: string, at: number, overrides: Partial<RegistryEntry> & { value?: string } = {}): RegistryEntry {
  const { value = scenario, ...rest } = overrides;
  const actions: ScenarioAction[] = [{ type: "setValue", control: "txtName", value }, { type: "capture", name: "after" }];
  return {
    case: `build-a@${scenario}`, fixtureCase: "build-a", mode: "build", scenario, fixture: "../fixtures/characters/a.chum", actions, actionsSha256: actionsSha256("build-a", actions),
    target: `frmCreate#${scenario}`, sourceSha256: source, proofs: { controls: ["frmCreate.txtName"], interactions: ["frmCreate.txtName.TextChanged", "frmCreate.cmdX.Click#Message_X"] },
    visual: { outcome: "clear", differing: [] }, provenance: { thread, runId: "run-1", records: [`${thread}/rank/1`, `${thread}/frmCreate#${scenario}/scenario/1`] }, admittedUtc: minute(at), ...rest,
  };
}

function publishing(options: { gate?: (commit: string) => GateState; stop?: () => boolean } = {}) {
  const repository = publishingRepository({ "parity/fixtures/characters/a.chum": "<character/>\n", "Chummer/a.cs": "one\n" }, options);
  const paths = registryPaths(repository.folder);
  /** Writes entries and attempts into the working tree as discoveries do. */
  const discovered = (entries: RegistryEntry[], attempts: { target: string; thread: string; at: number; outcome?: AttemptOutcome }[] = []) => {
    const before = readRegistry(paths) ?? emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 });
    if (entries.length > 0) writeRegistry(paths, admit(before, entries).registry);
    const document = structuredClone(readAttempts(paths.attempts)) as { schemaVersion: 1; sources: Record<string, Record<string, object[]>> };
    for (const { target, thread, at, outcome = "admitted" } of attempts) ((document.sources[source] ??= {})[target] ??= []).push({ outcome, thread, attemptedUtc: minute(at) });
    writeAttempts(paths.attempts, document as never);
  };
  const publish = (sleep: (milliseconds: number) => Promise<void> = repository.pass, use = repository.gh) => publishCases({
    git: repository.git, host: gitHubHost(repository.git, use), registry: paths, names: ["DESKTOP-1", "Someone"], sleep, stopRequested: options.stop ?? (() => false), now: repository.now,
    modelOf: async (record) => (record.endsWith("/rank/1") ? "model-a" : null), log: (line) => repository.lines.push(line),
  });
  const published = () => (JSON.parse(repository.onDefault("parity/discovery/registry.json")) as { entries: RegistryEntry[] }).entries.map((item) => item.case);
  return { ...repository, paths, discovered, publish, published };
}

const brief = (publication: Awaited<ReturnType<typeof publishCases>>) => publication.discoveries.map((item) => `${item.discovery} ${item.cases.length} ${item.status}: ${item.reason}`);

test("each discovery's cases become a pull request of their own, merged before the next is opened, and the checkout stays as it is", async () => {
  const opened: string[] = [];
  const repository = publishing({ gate: () => {
    opened.push(repository.pulls.map((pull) => pull.state).join(" "));
    return "passed";
  } });
  const two = entry("two", "disc-1", 2);
  const tooltipOnly = { ...two, proofs: { controls: [], interactions: [], tooltips: ["frmCreate.lblTwo"] } };
  repository.discovered([entry("late", "disc-2", 9), entry("one", "disc-1", 1), tooltipOnly],
    [{ target: "frmCreate#one", thread: "disc-1", at: 3 }, { target: "frmCreate#none", thread: "disc-0", at: 0, outcome: "no-new-proof" }, { target: "frmCreate#late", thread: "disc-2", at: 9 }]);
  repository.onMain({ "Chummer/a.cs": "two\n" });
  const before = [repository.plain("rev-parse", "HEAD"), repository.plain("status", "--porcelain")];
  const result = await repository.publish();
  deepStrictEqual([result.failure, brief(result)], [null, ["disc-1 2 merged: null", "disc-2 1 merged: null"]]);
  deepStrictEqual(opened, ["OPEN", "MERGED OPEN"]);
  deepStrictEqual(repository.pulls.map((pull) => [pull.branch, pull.title]), [["loop-cases/disc-1", "Loop cases: 2 cases from disc-1"], ["loop-cases/disc-2", "Loop cases: 1 case from disc-2"]]);
  deepStrictEqual([repository.plain("rev-parse", "HEAD"), repository.plain("status", "--porcelain")], before);
  // The default branch ends with exactly the bytes the discoveries wrote, the attempts that admitted nothing included.
  for (const path of ["parity/discovery/registry.json", "parity/cases/discovered.json", "parity/discovery/attempts.json"]) {
    equal(`${repository.onDefault(path)}\n`, readFileSync(join(repository.folder, path), "utf8"));
  }
  equal(repository.onDefault("Chummer/a.cs"), "two");
  equal(repository.plain("diff", "--name-only", `${repository.pulls[0]!.headCommit}^`, repository.pulls[0]!.headCommit), "parity/cases/discovered.json\nparity/discovery/attempts.json\nparity/discovery/registry.json");
  const { body } = repository.pulls[0]!;
  ok(body.startsWith("<!-- parity-loop-cases: disc-1 -->\n") && body.includes("| `build-a@one` | `frmCreate#one` | 2 | 1 | 1 | 1 | 0 | alike |") && body.includes("| `build-a@two` | `frmCreate#two` | 2 | 0 | 0 | 0 | 1 | alike |") && body.includes("| Chose what to test | model-a |\n| Wrote the test plans | not recorded |"), body);
  deepStrictEqual(await repository.publish(), { failure: null, discoveries: [] });
});

test("a registry the default branch has already grows, keeps cases only it has, and takes a case proven on a newer source", async () => {
  const repository = publishing();
  repository.discovered([entry("one", "disc-1", 1), entry("two", "disc-1", 2)]);
  await repository.publish();
  repository.onMain({ "Chummer/b.cs": "one\n" });
  // Another machine's case.
  repository.plain("fetch", "-q", "origin", "main");
  const other = admit(JSON.parse(repository.onDefault("parity/discovery/registry.json")), [entry("other", "disc-9", 5)]).registry;
  repository.onMain({ "parity/discovery/registry.json": documentText(other), "parity/cases/discovered.json": documentText(renderCaseFile(other)) });
  const newer = "b".repeat(64);
  repository.discovered([entry("two", "disc-3", 20, { sourceSha256: newer }), entry("three", "disc-3", 21, { sourceSha256: newer })]);
  deepStrictEqual(brief(await repository.publish()), ["disc-3 2 merged: null"]);
  deepStrictEqual(repository.published(), ["build-a@one", "build-a@other", "build-a@three", "build-a@two"]);
  ok(repository.pulls[1]!.body.includes("They replace cases that were proven on another version of the source: `build-a@two`."));
  deepStrictEqual(await repository.publish(), { failure: null, discoveries: [] });
});

test("a case that may hold something private, types the machine's name or needs an unknown character is kept back; the others are published", async () => {
  const repository = publishing();
  repository.discovered([
    entry("fine", "disc-1", 1), entry("path", "disc-1", 2, { value: "E:\\work\\a.chum" }), entry("name", "disc-1", 3, { value: "by someone" }),
    entry("mail", "disc-1", 4, { value: "a.b@example.test" }), entry("own", "disc-2", 5, { fixture: "../../out/mine.chum" }), entry("lacking", "disc-2", 6, { fixture: "../fixtures/characters/b.chum" }),
  ]);
  const result = await repository.publish();
  deepStrictEqual(brief(result), ["disc-1 1 merged: null", "disc-2 0 not_merged: none of these cases may be published"]);
  deepStrictEqual(result.discoveries.flatMap((item) => item.withheld.map((one) => `${one.case} ${one.reason}`)), [
    "build-a@path it holds a path of a machine", "build-a@name it types the name of this machine or its user", "build-a@mail it holds an e-mail address",
    "build-a@own its character is not in the repository", "build-a@lacking its character is not in the repository",
  ]);
  deepStrictEqual([repository.published(), repository.pulls.length], [["build-a@fine"], 1]);
  ok(!repository.pulls[0]!.body.includes("work") && !repository.onDefault("parity/cases/discovered.json").includes("someone"));
  // Kept back again, with no empty pull request.
  await repository.publish();
  equal(repository.pulls.length, 1);
});

test("a failed gate leaves the pull request open and the next discovery is published; a later try brings it up to date", async () => {
  let fail = true;
  const repository = publishing({ gate: () => (fail && repository.pulls.length === 1 ? "failed" : "passed") });
  repository.discovered([entry("one", "disc-1", 1), entry("two", "disc-2", 2)]);
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 not_merged: CI's gate failed", "disc-2 1 merged: null"]);
  fail = false;
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 merged: null"]);
  deepStrictEqual([repository.published(), repository.pulls.length], [["build-a@one", "build-a@two"], 2]);
});

test("a refused pull request is brought up to date when a later discovery replaced one of its cases, and when only the default branch moved", async () => {
  let fail = true;
  // What CI said of a commit stays.
  const refused = new Set<string>();
  const repository = publishing({ gate: (commit) => {
    if (fail) refused.add(commit);
    return refused.has(commit) ? "failed" : "passed";
  } });
  repository.discovered([entry("zero", "disc-0", 0), entry("one", "disc-1", 1), entry("two", "disc-1", 2)], [{ target: "x", thread: "disc-0", at: 0 }, { target: "y", thread: "disc-1", at: 3 }]);
  await repository.publish();
  const asked = repository.plain("ls-remote", "origin", "refs/heads/loop-cases/disc-1");
  deepStrictEqual(brief(await repository.publish()), ["disc-0 1 not_merged: CI's gate failed", "disc-1 2 not_merged: CI's gate failed"]);
  equal(repository.plain("ls-remote", "origin", "refs/heads/loop-cases/disc-1"), asked);
  const newer = "b".repeat(64);
  repository.discovered([entry("zero", "disc-2", 9, { sourceSha256: newer }), entry("two", "disc-2", 10, { sourceSha256: newer })]);
  repository.onMain({ "Chummer/a.cs": "CI repaired\n" });
  fail = false;
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 merged: null", "disc-2 2 merged: null"]);
  deepStrictEqual(repository.published(), ["build-a@one", "build-a@two", "build-a@zero"]);
  equal(repository.pulls[1]!.title, "Loop cases: 1 case from disc-1");
  ok(!repository.pulls[1]!.body.includes("build-a@two"));
});

test("a discovery whose pull request cannot be opened does not hold up the next", async () => {
  const repository = publishing();
  repository.discovered([entry("one", "disc-1", 1), entry("two", "disc-2", 2)]);
  deepStrictEqual(brief(await repository.publish(undefined, (args, input) => {
    if (args[1] === "create" && args.includes("loop-cases/disc-1")) throw new SetupError("refused");
    return repository.gh(args, input);
  })), ["disc-1 1 not_merged: refused", "disc-2 1 merged: null"]);
});

test("the fixes come first, and while one waits for CI no cases are published", async () => {
  let state: GateState = "pending";
  const repository = publishing({ gate: () => state });
  repository.fix("wf-1/d-1", { "Chummer/a.cs": "two\n" });
  repository.discovered([entry("one", "disc-1", 1)]);
  const publish = () => publishChanges({
    git: repository.git, host: gitHubHost(repository.git, repository.gh), registry: repository.paths, names: [], metGoals: () => [], program: null, sleep: repository.pass, stopRequested: () => false, now: repository.now, modelOf: async () => null, log: () => {}, tuningEvidence: async () => { throw new Error("no tuning was expected"); },
    evidence: async () => ({ claim: null, summary: "Sets it.", models: [], targets: [], cases: 1, compared: 1, cleared: 0, leftovers: [] }),
  });
  const waiting = PublicationSchema.parse(await publish());
  deepStrictEqual([waiting.waiting, waiting.cases, repository.pulls.length], [true, undefined, 1]);
  state = "passed";
  const done = PublicationSchema.parse(await publish());
  deepStrictEqual([done.waiting, done.fixes[0]!.status, done.cases!.discoveries[0]!.status, repository.pulls.map((pull) => pull.branch)], [undefined, "merged", "merged", ["loop-fix/wf-1/d-1", "loop-cases/disc-1"]]);
});

test("while a pull request's CI has not ended no other is opened, and an interruption is an error a later try continues", async () => {
  let state: GateState = "pending";
  const repository = publishing({ gate: () => state });
  repository.discovered([entry("one", "disc-1", 1), entry("two", "disc-2", 2)]);
  await rejects(repository.publish(async (milliseconds) => {
    if (milliseconds > 0) throw new Error("interrupted");
  }), /interrupted/);
  deepStrictEqual(brief(await repository.publish()), [`disc-1 1 not_merged: CI's gate did not pass within ${gateTimeoutMilliseconds / 60_000} minutes`]);
  equal(repository.pulls.length, 1);
  state = "passed";
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 merged: null", "disc-2 1 merged: null"]);
  const stopped = publishing({ stop: () => true });
  stopped.discovered([entry("one", "disc-1", 1)]);
  deepStrictEqual([brief(await stopped.publish()), stopped.pulls.length], [[], 0]);
  match(stopped.lines.at(-1)!, /asked to stop/);
});

test("a branch pushed before its pull request was opened is used; one that holds something else, and a closed pull request, are left alone", async () => {
  const repository = publishing();
  repository.discovered([entry("one", "disc-1", 1)]);
  await rejects(repository.publish(undefined, (args, input) => {
    if (args[1] === "create") throw new Error("killed");
    return repository.gh(args, input);
  }), /killed/);
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 merged: null"]);

  const taken = publishing({ gate: () => "failed" });
  taken.discovered([entry("one", "disc-1", 1)]);
  await taken.publish();
  taken.plain("fetch", "-q", "origin", "loop-cases/disc-1");
  const sneaky = taken.plain("commit-tree", "main^{tree}", "-p", "FETCH_HEAD", "-m", "Another change");
  taken.plain("push", "-q", "origin", `${sneaky}:refs/heads/loop-cases/disc-1`);
  deepStrictEqual(brief(await taken.publish()), ["disc-1 1 not_merged: the branch loop-cases/disc-1 holds something else than the discovery's cases"]);
  taken.pulls[0] = { ...taken.pulls[0]!, state: "CLOSED" };
  deepStrictEqual([brief(await taken.publish()), taken.pulls.length], [["disc-1 1 not_merged: it was closed without a merge"], 1]);
});

test("cases somebody removed from the default branch are not published again", async () => {
  const repository = publishing();
  repository.discovered([entry("one", "disc-1", 1), entry("two", "disc-1", 2)]);
  await repository.publish();
  const kept = emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 });
  const registry = admit(kept, [entry("one", "disc-1", 1)]).registry;
  repository.onMain({ "parity/discovery/registry.json": documentText(registry), "parity/cases/discovered.json": documentText(renderCaseFile(registry)) });
  deepStrictEqual(brief(await repository.publish()), ["disc-1 1 not_merged: its pull request was merged before, and the default branch lacks these cases"]);
  deepStrictEqual(repository.published(), ["build-a@one"]);
});

test("without cases GitHub is not asked; files that do not belong together and a CLI that fails are recorded", async () => {
  const quiet = publishing();
  deepStrictEqual([await quiet.publish(), quiet.calls], [{ failure: null, discoveries: [] }, []]);
  const broken = publishing();
  broken.discovered([entry("one", "disc-1", 1)]);
  match((await broken.publish(undefined, () => "<html>")).failure!, /JSON/);
  rmSync(broken.paths.caseFile);
  match((await broken.publish()).failure!, /is missing/);
  match(broken.lines.at(-1)!, /NOT published/);
});

test("private text is known by its shape, and what cases usually hold is not", () => {
  deepStrictEqual(["C:\\Users\\x", "/home/x/y", "/opt/a/b", "//host/share", "%TEMP%\\x", "a@b.example", "https://example.test", "www.example.test", `sk-ant-${"x".repeat(20)}`, `ghp_${"a".repeat(30)}`].map(privateText),
    [...Array<string>(5).fill("a path of a machine"), "an e-mail address", "a link", "a link", "a key", "a key"]);
  for (const text of ["build-a@powercontrol-cf02d3c2", "../fixtures/characters/Skull Carver - career.chum", "PowerControl/-", "frmCareer#txtHeight_TextChanged", "disc-1/frmCreate/tabA/scenario/1", source]) equal(privateText(text), null);
});
