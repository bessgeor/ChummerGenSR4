import { deepEqual, equal, match } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { enginePhase, readTasks } from "../src/engine/engine-files.js";
import { changed, passedTests, type GoalReplies } from "./goal-fixtures.js";
import { beside, build, first, second, writes } from "./gsd-path-build.js";
import { file, good } from "./gsd-path-wave.js";

test("a wave that fails only together is repaired by the engine's own task", async () => {
  let isBroken = true;
  const run = await build([{ ...first, serves: true }, { ...beside, serves: true }], {
    "goal-dev": (call, attempt) => {
      if (!/Both write it/.test(call.prompt)) return writes["goal-dev"]!(call, attempt);
      isBroken = false;
      return changed({ [file]: `${good}// repaired\r\n`, [second]: "class Repaired { }\r\n" })(call);
    },
  }, {
    test: ({ label }) =>
      label === "goal wave-1 tests" && isBroken
        ? ({ passed: false, stage: "tests", failures: ["Both write it: List<int>."] } as never)
        : passedTests(),
  });
  const end = await run.start();
  equal(end.reason, null, end.reason ?? "");
  const tasks = readTasks(run.project);
  deepEqual(tasks.map((task) => [task.id, task.wave, task.isRepair, task.status]), [
    ["T001", 1, false, "done"], ["T002", 1, false, "done"], ["T003", 2, true, "done"],
  ]);
  deepEqual([...tasks[2]!.files].sort(), [second, file].sort());
  deepEqual(run.reviews(), ["wave-1.cycle1.md", "wave-1.cycle2.md"]);
  match(readFileSync(join(run.project, ".project/review/wave-1.cycle1.md"), "utf8"), /blocked/);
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
