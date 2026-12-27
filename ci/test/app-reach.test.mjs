import { deepEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { addReport, lost } from "../app-reach.mjs";

const method = (name) => `System.Void Chummer.${name}`;
/** One of coverlet's reports, in which `hits` says how often each method ran. */
const report = (hits) => ({
  "ChummerGenSR4.Core.dll": {
    "Core/Gear.cs": { "Chummer.Gear": Object.fromEntries(Object.entries(hits).map(([name, count]) => [method(name), { Lines: { 1: count, 2: 0 }, Branches: [] }])) },
  },
});
const methods = (...reports) => reports.reduce((into, hits) => addReport(report(hits), into), new Map());

test("a method counts as reached when one of the test projects reached it", () => {
  deepEqual([...methods({ "Gear::Load()": 0, "Gear::Save()": 2 }, { "Gear::Load()": 1, "Gear::Save()": 0 }).values()], [true, true]);
});

test("a method that tests reached and that is still there has to be reached", () => {
  const before = methods({ "Gear::Load()": 1, "Gear::Save()": 0 });
  deepEqual(lost(before, before), []);
  deepEqual(lost(before, methods({ "Gear::Load()": 0, "Gear::Save()": 1 })), [method("Gear::Load()")]);
  deepEqual(lost(before, methods({ "Gear::Load()": 1, "Gear::Save()": 0, "Gear::New()": 0 })), []);
});

test("a method that moved to another class or takes other parameters keeps its tests, and one that is gone is not missed", () => {
  const before = methods({ "Gear::Load(System.String)": 1 });
  deepEqual(lost(before, methods({ "GearFile::Load(System.String)": 1 })), []);
  equal(lost(before, methods({ "GearFile::Load(System.String)": 0 })).length, 1);
  equal(lost(before, methods({ "Gear::Load(Chummer.GearData)": 0 })).length, 1);
  deepEqual(lost(before, methods({ "Gear::Load(Chummer.GearData)": 1 })), []);
  deepEqual(lost(before, methods({ "GearFile::Load(System.Int32)": 0 })), []);
});

test("the command fails for a lost method and without a report", () => {
  const folder = mkdtempSync(join(tmpdir(), "app-reach-"));
  try {
    for (const [name, hits] of [["before", 1], ["after", 0]]) {
      mkdirSync(join(folder, name));
      writeFileSync(join(folder, name, "a.json"), JSON.stringify(report({ "Gear::Load()": hits })));
    }
    const run = (...names) => spawnSync(process.execPath, [resolve(import.meta.dirname, "../app-reach.mjs"), ...names.map((name) => join(folder, name))], { encoding: "utf8" });
    equal(run("before", "before").status, 0);
    const failed = run("before", "after");
    equal(failed.status, 1);
    match(failed.stderr, /1 that they reached before.*\n.*Gear::Load\(\)/);
    equal(run("before", "none").status, 2);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
