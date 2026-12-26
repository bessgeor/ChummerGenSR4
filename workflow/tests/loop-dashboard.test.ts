import { deepStrictEqual, equal, match, rejects } from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { shellPage } from "../src/dashboard/dashboard-server.js";
import { listen, servesDashboard } from "../src/dashboard/listen.js";
import { LoopDashboard, withDashboard } from "../src/loop-driver/loop-dashboard.js";
import type { SupervisorDependencies } from "../src/loop-driver/supervise-loop.js";
import { scratch } from "./diagnosis-fixtures.js";
import { until } from "./loop-harness.js";

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A stand-in for the dashboard that notes its process ID and ends as the real one does. */
function standIn(): { readonly script: string; readonly pids: () => number[] } {
  const folder = scratch("loop-dashboard-");
  const [script, notes] = [join(folder, "dashboard.ts"), join(folder, "pids")];
  writeFileSync(script, `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(notes)}, process.pid + "\\n");\nprocess.once("disconnect", () => process.exit(0));\nsetInterval(() => undefined, 1000);\n`);
  return { script, pids: () => (existsSync(notes) ? readFileSync(notes, "utf8").trim().split("\n").map(Number) : []) };
}

test("a loop's dashboard is started once, ends when it is stopped and is followed by a new one", async () => {
  const { script, pids } = standIn();
  const dashboard = new LoopDashboard(script, resolve("."), () => undefined);
  dashboard.start();
  dashboard.start();
  await until(() => pids().length === 1);
  equal(dashboard.stop(), true);
  equal(dashboard.stop(), false);
  await until(() => !isAlive(pids()[0]!));
  dashboard.start();
  await until(() => pids().length === 2);
  dashboard.stop();
  await until(() => !isAlive(pids()[1]!));
});

test("a dashboard that crashes is named, and the next process of the loop starts it again", async () => {
  const { script, pids } = standIn();
  const lines: string[] = [];
  const dashboard = new LoopDashboard(script, resolve("."), (line) => lines.push(line));
  dashboard.start();
  await until(() => pids().length === 1);
  process.kill(pids()[0]!, "SIGKILL");
  await until(() => lines.length === 1);
  match(lines[0]!, /^The dashboard ended \(.+\)\. The loop goes on without it/);
  dashboard.start();
  await until(() => pids().length === 2);
  dashboard.stop();
});

test("no dashboard outlives a killed loop", async () => {
  const { script, pids } = standIn();
  const loop = join(scratch("loop-dashboard-loop-"), "loop.ts");
  const module = new URL("../src/loop-driver/loop-dashboard.ts", import.meta.url).href;
  writeFileSync(loop, `import { LoopDashboard } from ${JSON.stringify(module)};\nnew LoopDashboard(${JSON.stringify(script)}, ".", console.log).start();\nsetInterval(() => undefined, 1000);\n`);
  const child = spawn(process.execPath, ["--import", "tsx", loop], { stdio: ["ignore", "ignore", "inherit"] });
  await until(() => pids().length === 1);
  child.kill("SIGKILL");
  await until(() => !isAlive(pids()[0]!));
});

test("the supervisor's dashboard runs before each process of the loop and is renewed with a changed program", async () => {
  const calls: string[] = [];
  let goOn = false;
  const work = async () => ({ goOn, reason: "r" });
  const dependencies = withDashboard({ run: async (_: unknown, onLoop?: (loopId: string) => void) => { calls.push("run"); onLoop?.("loop-1"); return { exitStatus: 0, log: [], loopId: null }; }, repair: work, develop: work } as unknown as SupervisorDependencies, {
    start: () => void calls.push("start"), stop: () => calls.push("stop") > 0,
  });
  await dependencies.run([], (loopId) => calls.push(loopId));
  await dependencies.develop({ loopId: "loop-1", thread: "wf-1", isIdle: false });
  goOn = true;
  await dependencies.develop({ loopId: "loop-1", thread: "wf-1", isIdle: false });
  await dependencies.repair({ loopId: "loop-1", exitStatus: 3, log: [] });
  deepStrictEqual(calls, ["start", "run", "loop-1", "stop", "stop"]);
});

test("two processes open a new store at the same moment", async () => {
  const folder = scratch("loop-dashboard-store-");
  const script = join(folder, "open.ts");
  writeFileSync(script, `import { SqliteStore } from ${JSON.stringify(new URL("../src/store/sqlite-store.ts", import.meta.url).href)};
process.once("message", (start: number) => {
  for (let index = 0; index < 200; index++) {
    while (Date.now() < start + index * 10);
    new SqliteStore(${JSON.stringify(folder)} + "/" + index + ".sqlite").close();
  }
  process.disconnect();
});
process.send!("ready");
`);
  const openers = [0, 1].map(() => spawn(process.execPath, ["--import", "tsx", script], { stdio: ["ignore", "ignore", "inherit", "ipc"] }));
  const ends = openers.map((child) => once(child, "exit"));
  // tsx sends messages of its own.
  await Promise.all(openers.map((child) => new Promise<void>((ready) => child.on("message", (message) => void (message === "ready" && ready())))));
  for (const child of openers) child.send(Date.now() + 200);
  deepStrictEqual(await Promise.all(ends), [[0, null], [0, null]]);
});

const page = (body: string) => createServer((_, response) => void response.end(body));
const closed = (server: Server) => {
  server.closeAllConnections();
  return new Promise((resolveClose) => server.close(resolveClose));
};

test("a port in use is waited for only so long, and a dashboard is told from another server", async () => {
  const [before, other, next] = [page(shellPage("t")), page("something else"), page("")];
  const port = await listen(before, 0, 0);
  equal(await servesDashboard(port), true);
  equal(await servesDashboard(await listen(other, 0, 0)), false);
  await rejects(listen(next, port, 0), /cannot listen on 127\.0\.0\.1:\d+: .*EADDRINUSE/);
  const taken = listen(next, port, 30_000);
  await closed(before);
  equal(await taken, port);
  await Promise.all([closed(other), closed(next)]);
  equal(await servesDashboard(port), false);
});
