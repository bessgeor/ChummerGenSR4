import { deepStrictEqual, doesNotMatch, equal, match, throws } from "node:assert/strict";
import { test } from "node:test";
import { SetupError } from "../src/host/setup-error.js";
import { workflowPaths } from "../src/paths.js";
import { gitHubHost } from "../src/publication/pull-request-host.js";
import { decisionOf, readDebt } from "../src/retro/debt-history.js";
import { mostOpen, publishDebt } from "../src/retro/publish-debt.js";
import { writeRetro } from "../src/retro/retro-history.js";
import type { Finding, RetroDocument } from "../src/retro/retro-schemas.js";
import { publishingRepository } from "./publication-fixtures.js";
import { scratch } from "./diagnosis-fixtures.js";

const finding = (title: string, overrides: Partial<Finding> = {}): Finding => ({
  title,
  problem: "Each round starts from nothing.",
  runs: [{ run: "r1", why: "It undid the round before." }],
  extent: "3 of 4 runs.",
  exit: "tooling-debt",
  proposal: "Give the job what the round before answered.",
  ...overrides,
});

const retro = (number: number, findings: readonly Finding[], trial = false): RetroDocument => ({
  schemaVersion: 2,
  retroId: `retro-20260901T0${number}0000Z-abcd000${number}`,
  topic: "self-dev",
  trial,
  endedUtc: `2026-09-01T0${number}:00:00.000Z`,
  record: "r",
  lastUtc: "2026-09-01T00:00:00.000Z",
  open: [],
  runs: { r1: "ability-1/ability/dev/1" },
  read: ["r1"],
  answer: { outcome: "findings", reason: "It repeats itself.", findings: [...findings] },
});

/** A machine with these retros, and the harness's repository on a GitHub kept in memory. */
function machine(...retros: readonly RetroDocument[]) {
  const repository = publishingRepository({ "openspec/config.yaml": "schema: spec-driven\n" });
  const paths = workflowPaths(scratch("workflow-debt-"));
  for (const item of retros) writeRetro(paths, item);
  const lines: string[] = [];
  const host = gitHubHost(repository.git, repository.gh);
  const run = () =>
    publishDebt({
      paths,
      git: repository.git,
      host,
      names: ["george-pc"],
      now: () => new Date("2026-09-02T00:00:00.000Z"),
      log: (line) => lines.push(line),
    });
  /** What a person does with a pull request on GitHub. */
  const decide = (number: number, state: "MERGED" | "CLOSED", remark?: string) => {
    const pull = repository.pulls[number - 1]!;
    if (state === "MERGED") {
      repository.plain("fetch", "-q", "origin", `${pull.branch}:decided`, "main:refs/heads/main");
      repository.plain("push", "-q", "origin", "decided:main");
      repository.plain("branch", "-q", "-D", "decided");
    }
    const comments =
      remark === undefined ? [] : [{ authorAssociation: "OWNER", body: remark }];
    repository.pulls[number - 1] = { ...pull, state, comments };
  };
  return { ...repository, paths, lines, run, decide, host };
}

const change = "openspec/changes/debt-keep-the-last-answer-abcd0001-1";

test("a retro's debt becomes one pull request with an open change for each item", () => {
  const found = retro(1, [
    finding("Keep the last answer"),
    finding("A case", { exit: "eval-case" }),
    finding("Say what is open", { problem: "It read E:\\work\\notes.txt twice." }),
  ]);
  const { run, pulls, plain, paths, host } = machine(found, retro(2, [finding("Old")], true));
  run();
  run();
  equal(pulls.length, 1);
  const [pull] = pulls;
  equal(pull!.title, "Tooling debt: 2 items from a retro of self-dev");
  match(pull!.body, /the loop never merges this pull request/);
  const branch = `loop-debt/${found.retroId}`;
  equal(pull!.branch, branch);
  plain("fetch", "-q", "origin", branch);
  deepStrictEqual(plain("diff", "--name-only", "origin/main", "FETCH_HEAD").split("\n"), [
    `${change}/.openspec.yaml`,
    `${change}/proposal.md`,
    "openspec/changes/debt-say-what-is-open-abcd0001-2/.openspec.yaml",
    "openspec/changes/debt-say-what-is-open-abcd0001-2/proposal.md",
  ]);
  const text = plain("show", `FETCH_HEAD:${change}/proposal.md`);
  match(text, /^# Keep the last answer\n\nOrigin: evolution\n/);
  match(text, /- r1 \(`ability-1\/ability\/dev\/1`\): It undid the round before\./);
  match(plain("log", "-1", "--format=%B", "FETCH_HEAD"), /\n\nChange-Origin: evolution$/);
  doesNotMatch(`${pull!.body}${plain("show", "FETCH_HEAD")}`, /notes\.txt/);
  equal(readDebt(paths, found.retroId)!.outcome, "proposed");
  deepStrictEqual(decisionOf(paths, found), { decision: "none yet" });
  throws(() => host.merge(1, pull!.headCommit), /does not merge .* branch loop-debt/);
});

test("a later retro learns what a person approved and refused", () => {
  const first = retro(1, [finding("Keep the last answer"), finding("Say what is open")]);
  const second = retro(2, [finding("Ask twice")]);
  const { run, decide, plain, paths, lines } = machine(first, second);
  run();
  run();
  // The person deletes one item's folder on the branch and merges the rest.
  const branch = `loop-debt/${first.retroId}`;
  plain("fetch", "-q", "origin", branch);
  plain("switch", "-q", "-c", "edit", "FETCH_HEAD");
  plain("rm", "-q", "-r", "openspec/changes/debt-say-what-is-open-abcd0001-2");
  plain("commit", "-q", "-m", "Not this one");
  plain("push", "-q", "origin", `HEAD:${branch}`);
  plain("switch", "-q", "loop/x");
  decide(1, "MERGED");
  decide(2, "CLOSED", "Asking twice is fine.");
  run();
  deepStrictEqual(decisionOf(paths, first), {
    approved: ["Keep the last answer"],
    refused: ["Say what is open"],
    reason: null,
  });
  deepStrictEqual(decisionOf(paths, second), {
    approved: [],
    refused: ["Ask twice"],
    reason: "its proposal was closed without a merge: Asking twice is fine.",
  });
  match(lines.at(-2)!, /1 of 2 items approved/);
});

test("only a few wait for a person at a time", () => {
  const { run, pulls, decide } = machine(
    ...[1, 2, 3, 4].map((number) => retro(number, [finding(`Item ${number}`)])),
  );
  for (let times = 0; times < 5; times++) run();
  equal(pulls.length, mostOpen);
  decide(1, "CLOSED");
  run();
  equal(pulls.length, mostOpen + 1);
});

test("what names the machine stays on it", () => {
  const secret = finding("Ask george-pc");
  const { run, pulls, paths } = machine(retro(1, [secret]), retro(2, [secret, finding("Open")]));
  run();
  equal(pulls.length, 0);
  equal(readDebt(paths, retro(1, []).retroId)!.outcome, "withheld");
  run();
  match(pulls[0]!.body, /1 item more stays on the machine/);
  doesNotMatch(pulls[0]!.body, /george-pc/);
});

test("a try that was cut short is taken up, and a GitHub that fails is asked again", () => {
  const found = retro(1, [finding("Keep the last answer")]);
  const { gh, git, plain, pulls, paths } = machine(found);
  let fails = true;
  const lines: string[] = [];
  const host = gitHubHost(git, (args, input) => {
    if (fails && args[1] === "create") throw new SetupError("gh pr create failed");
    return gh(args, input);
  });
  const run = () =>
    publishDebt({ paths, git, host, names: [], now: () => new Date(0), log: (l) => lines.push(l) });
  run();
  fails = false;
  equal(readDebt(paths, found.retroId), null);
  match(lines[0]!, /could not be published or looked at/);
  const pushed = plain("ls-remote", "origin", `loop-debt/${found.retroId}`);
  run();
  equal(pulls.length, 1);
  equal(plain("ls-remote", "origin", `loop-debt/${found.retroId}`), pushed);
});
