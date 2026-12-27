import { deepEqual, equal, match } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { enginePhase, readTasks } from "../src/engine/engine-files.js";
import { changed, passedTests, revise, type GoalReplies } from "./goal-fixtures.js";
import { after, beside, build, first, second, writes } from "./gsd-path-build.js";
import { file, good } from "./gsd-path-wave.js";

/** A developer who does what a repair says, and otherwise what the task does. */
const repairing = (found: RegExp, files: Readonly<Record<string, string>>): GoalReplies => ({
  "goal-dev": (call, attempt) =>
    found.test(call.prompt) ? changed(files)(call) : writes["goal-dev"]!(call, attempt),
});

test("two tasks that the reviewer refuses together are repaired by one task of the engine", async () => {
  const combined: string[] = [];
  const run = await build([{ ...first, serves: true }, { ...beside, serves: true }], {
    ...repairing(/Both load it/, {
      [file]: `${good}// repaired\r\n`,
      [second]: "class Repaired { }\r\n",
    }),
    "goal-review": (call) => {
      if (!call.prompt.includes("2 tasks up to wave 1") && !call.prompt.includes("3 tasks up to wave 1"))
        return { answer: { verdict: "approve", summary: "It holds.", findings: [] } };
      combined.push(call.prompt);
      return {
        answer: combined.length === 1
          ? revise("Both load it: List<int>.")
          : { verdict: "approve", summary: "It holds.", findings: [] },
      };
    },
  });
  const end = await run.start();
  equal(end.reason, null);
  equal(combined.length, 2);
  const tasks = readTasks(run.project);
  deepEqual(tasks.map((task) => [task.id, task.wave, task.isRepair, task.status]), [
    ["T001", 1, false, "done"], ["T002", 1, false, "done"], ["T003", 2, true, "done"],
  ]);
  deepEqual([...tasks[2]!.files].sort(), [second, file].sort());
  deepEqual(run.reviews(), ["wave-1.cycle1.md", "wave-1.cycle2.md"]);
  match(readFileSync(join(run.project, ".project/review/wave-1.cycle1.md"), "utf8"), /blocked/);
  equal(enginePhase(run.project), "ship");
  // Three tasks with a round and a review each, and both reviews of the wave.
  equal(end.built!.goal.step!.records.length, 8);
});

test("a later wave that only its checks refuse is repaired too", async () => {
  let isBroken = true;
  const plan = [first, { ...after, id: "T002" }];
  const run = await build(plan, {
    "goal-dev": (call, attempt) => {
      if (/It breaks/.test(call.prompt)) isBroken = false;
      return writes["goal-dev"]!(call, attempt);
    },
  }, {
    test: ({ label }) =>
      label === "goal wave-2 tests" && isBroken
        ? ({ passed: false, stage: "tests", failures: ["It breaks."] } as never)
        : passedTests(),
  });
  equal((await run.start()).reason, null);
  deepEqual(run.reviews(), ["wave-1.cycle1.md", "wave-2.cycle1.md", "wave-2.cycle2.md"]);
  match(readFileSync(join(run.project, ".project/review/wave-2.cycle2.md"), "utf8"), /verify-only/);
  equal(enginePhase(run.project), "ship");
});

test("a wave that stays broken ends the build with what fails", async () => {
  const replies: GoalReplies = {
    "goal-dev": (call, attempt) => changed({ [file]: `${good}// try ${attempt}\r\n` })(call),
  };
  const run = await build([first], replies, {
    test: ({ label }) =>
      label === "goal wave-1 tests"
        ? ({ passed: false, stage: "tests", failures: ["Never holds."] } as never)
        : passedTests(),
  }, 2);
  const end = await run.start();
  equal(end.built, null);
  match(end.reason!, /wave 1 still fails after 2 reviews: [\s\S]*Never holds\./);
  equal(enginePhase(run.project), "build");
});
