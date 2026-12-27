import { deepStrictEqual, equal, rejects, strictEqual } from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Pause } from "../src/loop/loop-control.js";

/** A discovery that a loop does not run records no pause. */
const noPause = () => {};
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { fixtureAgents } from "./agent-fixtures.js";
import { discoveryThreadId, RunnerDiscovery, threadDiscoveryOptions } from "../src/discovery/thread-discovery.js";
import { SetupError } from "../src/host/setup-error.js";
import type { CoverageGoal } from "../src/goal/goal-file.js";
import type { RunOptions } from "../src/options/run-options.js";
import { goalOptions } from "./goal-fixtures.js";
import { FakeDiscoveryRunner, type FakeConclusion } from "./thread-discovery-fixtures.js";
import { tuning } from "./tuning-fixtures.js";

const options: RunOptions = {
  caseFile: "suite-cases.json", cases: ["a"], captures: ["common"], settingsOverlay: "overlay", threshold: 0.001, canonicalCache: "cache", canonicalCacheSource: "profile",
  noOcr: false, tessdata: null, only: null, recapture: false, diagnosis: true, agents: resolveAgentSettings(fixtureAgents), unattended: true, certificates: "certificates",
  tuning: { hypothesis: tuning({ jobKind: "hypothesis" }), scenario: tuning({ jobKind: "scenario" }) }, repair: null, widening: false,
  discovery: { caseFile: "characters.json", targets: 4 },
};

const scratch = () => mkdtempSync(join(tmpdir(), "workflow-thread-discovery-"));

test("the discovery thread takes the workflow thread as its baseline, the fixture case file, the targets and the options they share", () => {
  strictEqual(discoveryThreadId("wf-1"), "disc-wf-1");
  deepStrictEqual(threadDiscoveryOptions("wf-1", options), {
    from: "wf-1", caseFile: "characters.json", settingsOverlay: "overlay", threshold: 0.001, canonicalCache: "cache", canonicalCacheSource: "profile", targets: 4,
    unattended: true, agents: options.agents, certificates: "certificates", tuning: { scenario: tuning({ jobKind: "scenario" }) },
    goal: null,
  });
  const works = { ...options, goal: goalOptions };
  strictEqual(threadDiscoveryOptions("wf-1", works).goal, "plain-model");
  const covers = { ...works, goal: { ...goalOptions, coverage: { name: "coverage" } as CoverageGoal } };
  strictEqual(threadDiscoveryOptions("wf-1", covers).goal, "coverage", "it discovers for the goal that comes first");
  const { tuning: _none, ...older } = options;
  strictEqual("tuning" in threadDiscoveryOptions("wf-1", older), false);
});

test("a finished discovery thread's conclusion is read without running it again", async () => {
  const runner = new FakeDiscoveryRunner(scratch(), { exitStatus: 1, scenarios: [{ case: "build-x@s1", admission: "admitted", outcome: "finding" }] });
  const concluded = runner.finish("disc-wf-1", threadDiscoveryOptions("wf-1", options));
  const lines: string[] = [];
  const found = await new RunnerDiscovery(runner, (line) => lines.push(line), noPause).discover({ threadId: "wf-1", options });
  deepStrictEqual(found, { threadId: "disc-wf-1", exitStatus: 1, admitted: ["build-x@s1"], differing: ["build-x@s1"], documentPath: concluded.path, coverage: null });
  deepStrictEqual(runner.calls, []);
  deepStrictEqual(lines[0], "Discovery thread disc-wf-1 already finished; its conclusion is read without running it again.");
});

test("a discovery's coverage is read from its document: what its proofs added, the bindings out of reach and the rank's targets each in one list", async () => {
  const before = { controls: { active: 10, observed: 3 }, interactions: { active: 8, exercised: 1 } };
  const after = { controls: { active: 10, observed: 5 }, interactions: { active: 8, exercised: 2 } };
  const proved = { controls: 2, interactions: 1, prompts: 0 };
  const outOfReach = { total: 3, events: [{ event: "Click", count: 3 }], types: [{ type: "System.Windows.Forms.Label", count: 3 }] };
  // The registry covers t0, which was never ranked, and t3, t5 and t6, which discovery.json lists among the rank's targets by
  // attempt as well; the coverage record lists them as covered only.
  const attempts = { path: "attempts.json", feasibleUntried: ["t1", "t6"], tried: ["t2", "t3"], infeasible: ["t4", "t5"] };
  const coveredTargets = ["t0", "t3", "t5", "t6"];
  const read = async (conclusion: FakeConclusion) => {
    const runner = new FakeDiscoveryRunner(scratch(), conclusion);
    runner.finish("disc-wf-1", threadDiscoveryOptions("wf-1", options));
    return (await new RunnerDiscovery(runner, () => {}, noPause).discover({ threadId: "wf-1", options })).coverage;
  };
  deepStrictEqual(await read({ exitStatus: 0, scenarios: [], targets: 5, coverage: { before, after, outOfReach, coveredTargets }, attempts }),
    { proved, outOfReach, targets: { feasibleUntried: ["t1"], tried: ["t2"], infeasible: ["t4"], covered: coveredTargets } });
  // Targets but no register step: the targets by attempt are unknown. No target: only the covered ones are left to list.
  deepStrictEqual(await read({ exitStatus: 0, scenarios: [], targets: 5, coverage: { before, after, outOfReach, coveredTargets } }), { proved, outOfReach, targets: null });
  deepStrictEqual(await read({ exitStatus: 0, scenarios: [], targets: 0, coverage: { before, after: before, outOfReach, coveredTargets } }),
    { proved: { controls: 0, interactions: 0, prompts: 0 }, outOfReach, targets: { feasibleUntried: [], tried: [], infeasible: [], covered: coveredTargets } });
  // A document from before the covered targets and the bindings out of reach were recorded.
  deepStrictEqual(await read({ exitStatus: 0, scenarios: [], targets: 5, coverage: { before, after }, attempts }),
    { proved, outOfReach: null, targets: { feasibleUntried: ["t1", "t6"], tried: ["t2", "t3"], infeasible: ["t4", "t5"], covered: null } });
});

test("a discovery that proved only prompts counts them in its coverage, each once, beside the exercised bindings it left as they were", async () => {
  const counts = { controls: { active: 10, observed: 3 }, interactions: { active: 8, exercised: 1 } };
  const confirm = "frmCareer.cmdImproveBOD.Click#Message_ConfirmKarmaExpense";
  const runner = new FakeDiscoveryRunner(scratch(), {
    exitStatus: 0, targets: 0, coverage: { before: counts, after: counts, outOfReach: null },
    scenarios: [
      { case: "career-x@s1", admission: "admitted", outcome: "clear", interactions: [confirm] },
      { case: "career-y@s2", admission: "duplicate", outcome: "clear", interactions: [confirm, "frmCareer.cmdImproveBOD.Click#Message_NotEnoughKarma"] },
    ],
  });
  runner.finish("disc-wf-1", threadDiscoveryOptions("wf-1", options));
  const found = await new RunnerDiscovery(runner, () => {}, noPause).discover({ threadId: "wf-1", options });
  deepStrictEqual(found.coverage?.proved, { controls: 0, interactions: 0, prompts: 2 });
});

test("a discovery document that cannot be read is a setup error", async () => {
  const runner = new FakeDiscoveryRunner(scratch());
  const concluded = runner.finish("disc-wf-1", threadDiscoveryOptions("wf-1", options));
  writeFileSync(concluded.path, JSON.stringify({ registry: {} }));
  await rejects(new RunnerDiscovery(runner, () => {}, noPause).discover({ threadId: "wf-1", options }), (error: unknown) => error instanceof SetupError && error.message.includes("does not match its schema"));
});

test("a discovery conclusion with an exit status other than 0, 1 or 2 is a setup error", async () => {
  const runner = new FakeDiscoveryRunner(scratch(), { exitStatus: 3, scenarios: [] });
  runner.finish("disc-wf-1", threadDiscoveryOptions("wf-1", options));
  await rejects(new RunnerDiscovery(runner, () => {}, noPause).discover({ threadId: "wf-1", options }),
    (error: unknown) => error instanceof SetupError && error.message === "Discovery thread disc-wf-1 concluded with exit status 3; a conclusion has 0, 1 or 2.");
});

test("a workflow thread a loop runs gives its discovery thread the loop's gate, whose pauses count as the workflow thread's", async () => {
  const runner = new FakeDiscoveryRunner(scratch());
  const pauses: [string, Pause][] = [];
  await new RunnerDiscovery(runner, () => {}, (threadId, pause) => pauses.push([threadId, pause])).discover({ threadId: "wf-1", options }, undefined, "loop-folder");
  const gate = runner.gates[0]!;
  equal(gate.folder, "loop-folder");
  const pause: Pause = { startedUtc: "2026-11-01T10:00:00.000Z", endedUtc: "2026-11-01T10:05:00.000Z", milliseconds: 300_000 };
  gate.onPause!(pause);
  deepStrictEqual(pauses, [["wf-1", pause]]);
  // Without a loop, the discovery thread has no gate.
  const alone = new FakeDiscoveryRunner(scratch());
  await new RunnerDiscovery(alone, () => {}, () => {}).discover({ threadId: "wf-2", options });
  deepStrictEqual(alone.gates, [null]);
});
