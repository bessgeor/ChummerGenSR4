import { deepStrictEqual, rejects } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { MemoryGate } from "../src/host/memory-gate.js";
import { machineCpuPool, mergeTurn, modelSlots } from "../src/options/machine-limits.js";
import { localDataFolder } from "../src/options/profile.js";
import { scratch } from "./diagnosis-fixtures.js";
import { holdLocks } from "./lock-holder.js";

test("the processes of the machine share the places for builds and model jobs", async () => {
  const env = { LOCALAPPDATA: scratch("workflow-machine-") };
  const slots = join(localDataFolder(env), "slots");
  // Another process, as a loop in another folder is, has one of two places for builds and the only one for a model.
  const other = await holdLocks(join(slots, "cpu-1.lock"), join(slots, "model-1.lock"));
  const started: string[] = [];
  const pool = machineCpuPool({ cpuPool: 2 }, MemoryGate.open(), env);
  let finish = () => {};
  const first = pool.run(async () => {
    started.push("first");
    await new Promise<void>((resolve) => (finish = resolve));
  });
  const second = pool.run(async () => void started.push("second"));
  const signal = AbortSignal.timeout(500);
  await rejects(modelSlots(env).acquire(1, "job", { signal }), /waited for its turn/);
  deepStrictEqual(started, ["first"]);
  await other.kill();
  await second;
  finish();
  await first;
  deepStrictEqual(started, ["first", "second"]);
});

test("one loop of the machine merges at a time", async () => {
  const env = { LOCALAPPDATA: scratch("workflow-machine-") };
  const release = await mergeTurn(env);
  await rejects(mergeTurn(env, AbortSignal.timeout(300)), /waited for its turn/);
  release();
  (await mergeTurn(env))();
});
