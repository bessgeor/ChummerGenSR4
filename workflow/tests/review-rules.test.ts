import { deepStrictEqual, equal, notEqual, ok } from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { goalRecordPath, goalSha256, readGoals } from "../src/goal/met-goal.js";
import { rulesInForce } from "../src/goal/rules-in-force.js";
import {
  authorRules,
  reviewerRules,
  ReviewRuleSchema,
  rulesOfFiles,
  rulesOfFolders,
} from "../src/repair/review-rules.js";
import { scratch } from "./diagnosis-fixtures.js";
import { fixtureGoal } from "./goal-fixtures.js";

const checkout = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const model = { says: "Model.", files: ["Core/"], lasts: true };
const form = { says: "Form.", files: ["Chummer/frmCreate.cs"], lasts: false };
const rules = [model, form];

test("a rule belongs to a change that touches one of its files", () => {
  deepStrictEqual(rulesOfFiles(rules, ["Core/Character.cs", "README.md"]), [model]);
  deepStrictEqual(rulesOfFiles(rules, ["Chummer/frmCreate.cs"]), [form]);
  deepStrictEqual(rulesOfFiles(rules, ["Chummer/frmCreate.cs.bak", "tests/Core/A.cs"]), []);
  deepStrictEqual(rulesOfFolders(rules, ["Chummer/"]), [form]);
  deepStrictEqual(rulesOfFolders(rules, ["Core/Model/"]), [model]);
  deepStrictEqual(rulesOfFolders(rules, ["workflow/"]), []);
});

test("a prompt says nothing of rules when none belongs to the change", () => {
  deepStrictEqual([reviewerRules([]), authorRules([])], [[], []]);
  for (const lines of [reviewerRules(rules), authorRules(rules)]) {
    deepStrictEqual(lines.slice(-2), ["- For Core/: Model.", "- For Chummer/frmCreate.cs: Form."]);
  }
});

test("a rule names files of the repository", () => {
  for (const file of ["/Core/", "../Core/", "Core/../bin/", "C:/Core/", "Core\\", ""]) {
    equal(ReviewRuleSchema.safeParse({ ...model, files: [file] }).success, false, file);
  }
  equal(ReviewRuleSchema.safeParse({ ...model, files: [] }).success, false);
});

test("the rules of an approved goal are in force, and of a met one those that last", () => {
  const root = scratch();
  const write = (path: string, value: unknown) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(value));
  };
  const goal = { ...fixtureGoal, rules };
  write("workflow/goals/plain-model.json", goal);
  deepStrictEqual(rulesInForce(root), rules);
  write(goalRecordPath("plain-model"), {});
  deepStrictEqual(rulesInForce(root), [model]);
  const { approved: _, ...draft } = goal;
  write("workflow/goals/plain-model.json", draft);
  deepStrictEqual(rulesInForce(root), []);
  deepStrictEqual(rulesInForce(join(root, "nowhere")), []);
});

test("a rule may change without ending the guard of a met goal, and nothing else may", () => {
  equal(goalSha256({ ...fixtureGoal, rules }), goalSha256(fixtureGoal));
  notEqual(goalSha256({ ...fixtureGoal, notes: ["Another."] }), goalSha256(fixtureGoal));
});

test("each committed goal has a rule that lasts, about files that exist", () => {
  for (const goal of readGoals(checkout).values()) {
    ok(goal.rules?.some((rule) => rule.lasts), goal.name);
    for (const file of goal.rules!.flatMap((rule) => rule.files)) {
      ok(existsSync(join(checkout, file)), `${goal.name}: ${file}`);
    }
  }
});
