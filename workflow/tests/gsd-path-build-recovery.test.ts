import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { readTasks } from "../src/engine/engine-files.js";
import { beside, build, first, second, writes } from "./gsd-path-build.js";
import { file } from "./gsd-path-wave.js";

test("a harness that stops while a task is reviewed goes on there", async () => {
  const stop = new AbortController();
  let path = "";
  const run = await build([first, beside], {
    ...writes,
    "goal-review": (call, attempt) => {
      if (attempt === 1) {
        path = call.prompt.includes(second) ? second : file;
        stop.abort();
        throw new Error("stopped");
      }
      return { answer: { verdict: "approve", summary: "It holds.", findings: [] } };
    },
  });
  await rejects(run.start(stop.signal));
  const end = await run.start();
  equal(end.reason, null);
  const developed = run.agents.calls.filter(
    (call) => call.kind === "goal-dev" && call.prompt.includes(path),
  );
  equal(developed.length, 1);
});

/** Ends the programs that the engine started for a task, as a restart of the computer does. */
function killCoder(project: string, task: string): void {
  const options = { cwd: project, encoding: "utf8" } as const;
  const common = execFileSync("git", ["rev-parse", "--git-common-dir"], options).trim();
  const names = readdirSync(resolve(project, common), { recursive: true, encoding: "utf8" });
  const state = names.find((name) => /attempt-1.state\.json$/.test(name) && name.includes(task))!;
  const { pid } = JSON.parse(readFileSync(resolve(project, common, state), "utf8")) as { pid: number };
  if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"]);
  else process.kill(-pid, "SIGKILL");
}

for (const [name, tasks] of [["alone", [first]], ["beside another", [first, beside]]] as const)
  test(`a task whose command was killed starts again and lands: ${name}`, async () => {
    let project = "";
    let kills = 0;
    const run = await build(tasks, {
      "goal-dev": (call, attempt) => {
        if (call.prompt.includes(file) && kills++ === 0) {
          killCoder(project, "T001");
          // The job runs until the harness sees that nobody waits for the task any more.
          return { hang: true };
        }
        return writes["goal-dev"]!(call, attempt);
      },
    });
    project = run.project;
    const end = await run.start();
    equal(end.reason, null);
    ok(run.lines.some((line) => line.startsWith("Task T001 was stopped and starts again")));
    equal(readTasks(run.project).every((task) => task.status === "done"), true);
  });

test("a check that could not run leaves the build where it is", async () => {
  const run = await build([first], writes, { savesStatus: () => 2 });
  const end = await run.start();
  deepEqual([end.built, end.executionFailure], [null, true]);
  run.host.script = {};
  const jobs = run.kinds().length;
  equal((await run.start()).reason, null);
  equal(run.kinds().length, jobs);
});
