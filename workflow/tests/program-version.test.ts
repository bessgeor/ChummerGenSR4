import { deepStrictEqual, equal, match } from "node:assert/strict";
import { test } from "node:test";
import { programVersionPath, publishProgramVersion } from "../src/publication/program-version.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { publishingRepository } from "./publication-fixtures.js";

const versionText = (commit: string) =>
  JSON.stringify({ repository: "somebody/harness", commit }, null, 2) + "\n";

/** A project that names the harness's first commit, and a harness two commits further; its checkout holds one of them. */
function twoRepositories(gate: () => GateState = () => "passed") {
  const harness = publishingRepository({ "tool.ts": "1\n" });
  const first = harness.plain("rev-parse", "main");
  harness.onMain({ "tool.ts": "2\n" });
  const second = harness.plain("rev-parse", "main");
  harness.plain("merge", "-q", "--ff-only", "main");
  harness.onMain({ "tool.ts": "3\n" });
  const project = publishingRepository({ [programVersionPath]: versionText(first) }, { gate });
  const publish = (program: typeof harness | null = harness) =>
    publishProgramVersion({
      git: project.git,
      host: gitHubHost(project.git, project.gh),
      program:
        program === null
          ? null
          : { git: program.git, host: gitHubHost(program.git, program.gh) },
      now: project.now,
      sleep: project.pass,
      stopRequested: () => false,
      log: (line) => project.lines.push(line),
    });
  const named = () => JSON.parse(project.onDefault(programVersionPath)).commit as string;
  return { harness, project, publish, named, first, second };
}

test("the project's CI follows to the published commit that the running harness holds", async () => {
  const { harness, project, publish, named, second } = twoRepositories();
  // A commit nobody published is no version CI could fetch.
  harness.commit({ "tool.ts": "local\n" }, "Local");
  await publish();
  equal(named(), second);
  deepStrictEqual(
    project.pulls.map(({ branch, state }) => [branch, state]),
    [[`loop-program/${second.slice(0, 12)}`, "MERGED"]],
  );
  equal(project.onDefault(programVersionPath), versionText(second).trim());
  equal(harness.pulls.length, 0);
  await publish();
  equal(project.pulls.length, 1);
});

test("a harness that does not pass the project's CI is left out, and tried on one pull request", async () => {
  let gate: GateState = "failed";
  const { project, publish, named, first, second } = twoRepositories(() => gate);
  await publish();
  equal(named(), first);
  match(project.lines.at(-1)!, /does NOT use this harness yet: CI's gate failed/);
  gate = "passed";
  await publish();
  equal(named(), second);
  equal(project.pulls.length, 1);
});

test("a version a person closed, a newer one and an unknown one are left alone", async () => {
  const closed = twoRepositories(() => "failed");
  await closed.publish();
  closed.project.pulls[0] = { ...closed.project.pulls[0]!, state: "CLOSED" };
  await closed.publish();
  match(closed.project.lines.at(-1)!, /was closed/);
  equal(closed.project.pulls.length, 1);

  const newer = twoRepositories();
  const third = newer.harness.plain("rev-parse", "main");
  newer.project.onMain({ [programVersionPath]: versionText(third) });
  await newer.publish();
  deepStrictEqual([newer.named(), newer.project.pulls.length], [third, 0]);

  const unknown = twoRepositories();
  unknown.project.onMain({ [programVersionPath]: versionText("0".repeat(40)) });
  await unknown.publish();
  match(unknown.project.lines.at(-1)!, /does NOT use this harness yet/);
  equal(unknown.project.pulls.length, 0);
});

test("a project that is the harness's own repository or names no harness gets nothing", async () => {
  const own = twoRepositories();
  await own.publish(null);
  deepStrictEqual([own.project.calls, own.project.lines], [[], []]);
  const { harness } = own;
  const bare = publishingRepository({ "a.txt": "a\n" });
  await publishProgramVersion({
    git: bare.git,
    host: gitHubHost(bare.git, bare.gh),
    program: { git: harness.git, host: gitHubHost(harness.git, harness.gh) },
    now: bare.now,
    sleep: bare.pass,
    stopRequested: () => false,
    log: (line) => bare.lines.push(line),
  });
  deepStrictEqual([bare.pulls, bare.lines], [[], []]);
});
