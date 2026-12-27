import { deepEqual, equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { enginePhase } from "../src/engine/engine-files.js";
import { codeTree, findProof } from "../src/engine/proofs.js";
import { changed } from "./goal-fixtures.js";
import { after, beside, build, first, second, third, writes } from "./gsd-path-build.js";
import { file } from "./gsd-path-wave.js";

test("a plan of two waves is built, each wave checked and reviewed before the next", async () => {
  const run = await build([first, beside, after]);
  const end = await run.start();
  equal(end.reason, null);
  equal(end.built!.goal.next, "promote");
  const step = end.built!.goal.step!;
  equal(step.id, "wave-2");
  // The combined change holds the code of all tasks and none of the engine's records.
  const changes = run.dependencies.worktrees.changes(step.start, step.tip!);
  deepEqual(changes.map((item) => item.path).sort(), [second, third, file].sort());
  equal(end.spentMs, step.spentMs);
  // A round and a review for each task, and the review of the first wave, which the plan asks for.
  equal(step.records.length, 7);
  deepEqual(run.reviews(), ["wave-1.cycle1.md", "wave-2.cycle1.md"]);
  equal(enginePhase(run.project), "ship");
  ok(findProof(run.proofs, "whole", codeTree(run.project, "HEAD")));
  const jobs = run.kinds().length;
  // The build is over, so another start does no work again.
  equal((await run.start()).built!.goal.step!.tip, step.tip);
  equal(run.kinds().length, jobs);
});

test("a task that is given up ends the build with its reason", async () => {
  const run = await build([first], {
    "goal-dev": changed({ [file]: "class XmlManager { int a; }\r\n" }),
  });
  const end = await run.start();
  equal(end.built, null);
  match(end.reason!, /task T001 was given up at progress/);
});

test("a task of the second wave is measured against the result of the first", async () => {
  // It takes one use back in, which is no more than the accepted source has.
  const run = await build([first, { ...after, id: "T002" }], {
    "goal-dev": (call, attempt) =>
      call.prompt.includes(third)
        ? changed({ [third]: `class Xml { /* ${attempt} */ }\r\n` })(call)
        : writes["goal-dev"]!(call, attempt),
  });
  match((await run.start()).reason!, /^task T002 was given up at progress: .*more than the 0 before/);
});
