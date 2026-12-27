import { deepEqual, equal, match, ok } from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { openTaskDesk, type TaskRequest } from "../src/engine/task-desk.js";
import { plannedProject } from "./gsd-path-project.js";

const work = mkdtempSync(join(tmpdir(), "gsd-path-desk-"));
after(() => rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const folder = (name: string) => {
  mkdirSync(join(work, name));
  return join(work, name);
};

const write = ({ task, folder: isolate }: TaskRequest) => {
  mkdirSync(join(isolate, "src"), { recursive: true });
  writeFileSync(join(isolate, "src", `${task.toLowerCase()}.txt`), "one\r\n");
};

test("GSD Path has the harness build its tasks, keeps one that waits and lands both", async () => {
  const { project, git, round, answer } = await plannedProject(folder("round"), ["T001", "T002"]);
  const asked: TaskRequest[] = [];
  const first = await openTaskDesk(work, async (request, signal) => {
    asked.push(request);
    if (request.task === "T002") {
      // Works until the harness stops.
      await once(signal, "abort");
      throw new Error("stopped");
    }
    write(request);
    return { end: "ready", text: "1 rounds,\n1 reviews. Written." };
  });
  const running = round(first.command, 40);
  while (asked.length < 2) await new Promise((next) => setTimeout(next, 50));
  while (!git("log", "--format=%s").includes("T001"))
    await new Promise((next) => setTimeout(next, 200));
  await first.close();
  const stopped = await running;
  equal(first.failure(), null);
  deepEqual(stopped.blocked, []);
  deepEqual(stopped.questions.map((item) => item.task_id), ["T002"]);
  match(stopped.questions[0]!.question, /NEEDS-ORCHESTRATOR: the harness stopped/);

  const again: TaskRequest[] = [];
  const second = await openTaskDesk(work, async (request) => {
    again.push(request);
    write(request);
    return { end: "ready", text: "1 rounds, 1 reviews. Written." };
  });
  equal(second.command, first.command);
  await answer("T002");
  const ended = await round(second.command);
  await second.close();
  equal(ended.status, "done", JSON.stringify(ended));
  // The same worktree from the same commit, so the work goes on where it was.
  const before = asked.find((request) => request.task === "T002")!;
  deepEqual(again, [before]);
  for (const id of ["t001", "t002"])
    equal(git("cat-file", "-p", `HEAD:src/${id}.txt`), "one");
  const log = readFileSync(join(project, ".project", "tasks", "T001-write.md"), "utf8");
  match(log, /— coder: 1 rounds, 1 reviews\. Written\./);
});

/** The command as the engine starts it, without the engine. */
function start(command: string, file: string) {
  const [program, ...args] = [...command.matchAll(/"([^"]*)"/g)].map((part) => part[1]!);
  const child = spawn(program!, args, { cwd: work, stdio: ["pipe", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  child.stdin.end(
    `You are the coder for GSD Path task T007.\nTask file: ${file}\r\n` +
      `Recorded base: ${"a".repeat(40)}\n`,
  );
  return { child, ended: once(child, "close").then(([status]) => ({ status, output })) };
}

test("a failure of the harness is kept, and does not cost the task a try", async () => {
  const file = join(work, "failing.md");
  writeFileSync(file, "## Log");
  const desk = await openTaskDesk(work, () => Promise.reject(new Error("no disk\nspace")));
  const { status, output } = await start(desk.command, file).ended;
  await desk.close();
  equal(status, 0, output);
  match(output, /^RESULT: T007 blocked\n$/);
  match(readFileSync(file, "utf8"), /^## Log\n- NEEDS-ORCHESTRATOR: the harness failed: no disk space; go on\?/);
  equal((desk.failure() as Error).message, "no disk\nspace");
});

test("work ends when the engine stops its command, and a second command waits for that end", async () => {
  const file = join(work, "twice.md");
  writeFileSync(file, "## Log\n");
  const events: string[] = [];
  const desk = await openTaskDesk(work, async (_request, signal) => {
    if (events.length > 0) {
      events.push("second");
      return { end: "blocked", text: "given up" };
    }
    events.push("first");
    await once(signal, "abort");
    await new Promise((next) => setTimeout(next, 300));
    events.push("first ended");
    throw new Error("stopped");
  });
  const first = start(desk.command, file);
  while (events.length === 0) await new Promise((next) => setTimeout(next, 20));
  const second = start(desk.command, file);
  first.child.kill();
  equal((await second.ended).output, "RESULT: T007 blocked\n");
  deepEqual(events, ["first", "first ended", "second"]);
  equal(desk.failure(), null);
  await desk.close();
  match(readFileSync(file, "utf8"), /^## Log\n- \d{4}-\d\d-\d\d — coder: given up\n$/);
});

test("without a harness the task waits, and a closed desk takes nothing", async () => {
  const file = join(work, "alone.md");
  writeFileSync(file, "");
  const desk = await openTaskDesk(work, () => Promise.reject(new Error("never asked")));
  await desk.close();
  const { output } = await start(desk.command, file).ended;
  equal(output, "RESULT: T007 blocked\n");
  match(readFileSync(file, "utf8"), /NEEDS-ORCHESTRATOR: the harness stopped before it answered/);
  ok(desk.failure() === null);
});
