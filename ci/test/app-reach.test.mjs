import { deepEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { addReport, countLines, isLess, lost } from "../app-reach.mjs";

const method = (name) => `System.Void Chummer.${name}`;
/** One of coverlet's reports, in which `hits` says how often each method ran. */
const report = (hits) => ({
  "ChummerGenSR4.Core.dll": {
    "Core/Gear.cs": { "Chummer.Gear": Object.fromEntries(Object.entries(hits).map(([name, count]) => [method(name), { Lines: { 1: count, 2: 0 }, Branches: [] }])) },
  },
});
const methods = (...reports) => reports.reduce((into, hits) => addReport(report(hits), into), new Map());

test("a line counts as run when one of the test projects ran it", () => {
  deepEqual(countLines(methods({ "Gear::Load()": 0, "Gear::Save()": 2 }, { "Gear::Load()": 1, "Gear::Save()": 0 })), { run: 2, all: 4 });
});

test("a share is smaller by a single line, and not when both grow alike", () => {
  equal(isLess({ run: 9_999, all: 20_000 }, { run: 10_000, all: 20_000 }), true);
  equal(isLess({ run: 10_000, all: 20_001 }, { run: 10_000, all: 20_000 }), true);
  equal(isLess({ run: 2, all: 4 }, { run: 1, all: 2 }), false);
  equal(isLess({ run: 1, all: 1 }, { run: 1, all: 2 }), false);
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

test("the command fails for a smaller share and without a report, and only names a method whose loss is made up for", () => {
  const folder = mkdtempSync(join(tmpdir(), "app-reach-"));
  try {
    for (const [name, load, save] of [["before", 1, 0], ["less", 0, 0], ["other", 0, 1]]) {
      mkdirSync(join(folder, name));
      writeFileSync(join(folder, name, "a.json"), JSON.stringify(report({ "Gear::Load()": load, "Gear::Save()": save })));
    }
    const run = (...names) => spawnSync(process.execPath, [resolve(import.meta.dirname, "../app-reach.mjs"), ...names.map((name) => join(folder, name))], { encoding: "utf8" });
    equal(run("before", "before").status, 0);
    const less = run("before", "less");
    equal(less.status, 1);
    match(less.stdout, /run 0\.000 % \(0 of 4 code lines\).*before, 25\.000 %.*\n.*\n.*Gear::Load\(\)/);
    const other = run("before", "other");
    equal(other.status, 0);
    match(other.stdout, /Gear::Load\(\)/);
    equal(run("before", "none").status, 2);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
