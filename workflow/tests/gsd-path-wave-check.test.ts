import { deepEqual, equal, match } from "node:assert/strict";
import { test } from "node:test";
import { codeTree, findProof } from "../src/engine/proofs.js";
import { changed, goalPlan, passedTests } from "./goal-fixtures.js";
import { file, good, wave, type WaveScripts } from "./gsd-path-wave.js";

const second = "Core/Second.cs";

/** A wave of two tasks that were built side by side and taken in one after the other. */
async function landedWave(scripts: WaveScripts = {}) {
  const run = await wave(
    {
      "goal-dev": (call) =>
        call.prompt.includes(second)
          ? changed({ [second]: "class Second { }\r\n" })(call)
          : changed({ [file]: good })(call),
    },
    {
      ...scripts,
      plans: { T002: goalPlan({ files: [second], preparatory: true, cases: ["career-beta"] }) },
    },
  );
  const requests = [run.request("T001"), run.request("T002")];
  for (const request of requests) equal((await run.build(request)).end, "ready");
  // The engine's own records change with every task, and are no code.
  run.commit(".project/tasks/T001.md", "status: done");
  for (const request of requests) run.land(request);
  const head = codeTree(run.folder, "HEAD");
  return { ...run, proof: () => findProof(run.proofs, "whole", head), head };
}

test("all checks run once on what the tasks make together, and leave a proof for that code", async () => {
  const run = await landedWave();
  equal(run.proof(), null);
  equal(findProof(run.proofs, "task", run.head), null);
  const jobs = run.kinds().length;
  const { problem, state } = await run.check(["T001", "T002"]);
  equal(problem, null);
  equal(run.proof()?.of, "wave 1");
  equal(state.goal.next, "promote");
  equal(state.widenings["wave-1"]?.status, "verified");
  equal(state.goal.step!.after!.uses, 0);
  // Quick tests, window tests, saved characters and every level of the comparison; no model job.
  deepEqual(run.host.tests.slice(-2).map((item) => item.desktop), [false, true]);
  deepEqual(run.host.saves, ["goal wave-1 saves"]);
  const compared = run.widened.captures.filter((item) => item.request.label.startsWith("widen "));
  deepEqual(compared.map((item) => item.request.cases), [["build-alpha", "career-beta"]]);
  equal(run.kinds().length, jobs);

  const builds = run.widened.builds.length;
  equal((await run.check(["T001", "T002"])).problem, null);
  equal(run.widened.builds.length, builds);
});

test("a wave whose tasks passed alone but fail together has no proof, and says why", async () => {
  const run = await landedWave({
    goal: {
      test: ({ label }) =>
        label === "goal wave-1 tests"
          ? { passed: false, stage: "tests", failures: ["Both write it."] } as never
          : passedTests(),
    },
  });
  const { problem, executionFailure } = await run.check(["T001", "T002"]);
  equal(problem?.source, "tests");
  match(problem!.text, /Both write it\./);
  equal(executionFailure, false);
  equal(run.proof(), null);

  // Other code is checked anew.
  run.host.script = {};
  run.commit(second, "class Second { int repaired; }\r\n");
  equal((await run.check(["T001", "T002"])).problem, null);
  equal(run.proof(), null);
  equal(findProof(run.proofs, "whole", codeTree(run.folder, "HEAD"))?.of, "wave 1");
});

test("a screen that the tasks change together refuses the wave", async () => {
  const run = await landedWave({
    widening: {
      observe: (_request, name, capture, baseline) =>
        !baseline && name === "career-beta" && capture === "skills"
          ? { passed: false, candidate: [1, 2, 3] }
          : undefined,
    },
  });
  const { problem } = await run.check(["T001", "T002"]);
  equal(problem?.source, "screens");
  match(problem!.text, /career-beta\/skills/);
  equal(run.proof(), null);
});

test("a reviewer without an answer is no verdict on the code, and is asked again", async () => {
  const run = await landedWave();
  const failure = { failure: { kind: "timeout", message: "no answer", resetsAt: null } as never };
  const { reply } = run.agents;
  run.agents.reply = () => failure;
  const refused = await run.check(["T001", "T002"], 1, true);
  equal(refused.executionFailure, true, refused.problem?.text);
  run.agents.reply = reply;
  equal((await run.check(["T001", "T002"], 1, true)).problem, null);
});

test("a check that could not run is no verdict on the code, and runs again", async () => {
  const run = await landedWave({ goal: { savesStatus: () => 2 } });
  const { problem, executionFailure } = await run.check(["T001", "T002"]);
  match(problem!.text, /characters could not be saved/);
  equal(executionFailure, true);
  run.host.script = {};
  equal((await run.check(["T001", "T002"])).problem, null);
});
