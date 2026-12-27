import { deepStrictEqual, match } from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readCoverageGoal } from "../src/coverage/coverage-goal.js";
import { brokenWaysIn, brokenWaysOf } from "../src/coverage/source-ways.js";

const checkout = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("without ways everything that the app's source shows is named", () => {
  const goal = readCoverageGoal(checkout, "coverage");
  const broken = brokenWaysIn(checkout, goal, { schemaVersion: 1, goal: "coverage", cases: {} }, [])!;
  const counts = ["controls", "actions", "messages", "tooltips"].map((measure) => {
    const found = new RegExp(`(\\d+) of (\\d+) ${measure} have no way`).exec(broken)!;
    return [found[1] === found[2], Number(found[1]) > 100];
  });
  deepStrictEqual(counts, Array.from({ length: 4 }, () => [true, true]));
  const other = { ...goal, name: "never-met" };
  match(brokenWaysOf(checkout, other)!, /workflow\/goals\/ways\/never-met\.json is gone/);
});
