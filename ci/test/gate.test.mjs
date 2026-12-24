import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { notAsPlanned } from "../gate.mjs";

const planned = { typecheck: true, contracts: false, specs: false, dotnet: false, shards: [{ name: "1", tests: ["a.test.ts"] }] };
const needs = (results, plan = planned) => ({
  plan: { result: "success", outputs: { plan: JSON.stringify(plan) } },
  ...Object.fromEntries(Object.entries({ typecheck: "success", contracts: "skipped", specs: "skipped", dotnet: "skipped", workflow: "success", proposal: "skipped", ...results }).map(([job, result]) => [job, { result }])),
});

test("planned jobs that passed and unplanned ones that were skipped pass", () => {
  deepEqual(notAsPlanned(needs({})), []);
});

test("a planned job that failed, was cancelled or was skipped fails", () => {
  for (const result of ["failure", "cancelled", "skipped"]) deepEqual(notAsPlanned(needs({ workflow: result, typecheck: result })), ["typecheck", "workflow"]);
});

test("an unplanned job that ran fails, and so does a plan that did not succeed", () => {
  deepEqual(notAsPlanned(needs({ specs: "failure" })), ["specs"]);
  for (const result of ["failure", "cancelled"]) deepEqual(notAsPlanned({ ...needs({}), plan: { result, outputs: {} } }), ["plan"]);
});

test("a proposal of the loop passes only with its own check", () => {
  deepEqual(notAsPlanned(needs({ proposal: "success" }), true), []);
  for (const result of ["failure", "skipped"]) deepEqual(notAsPlanned(needs({ proposal: result }), true), ["proposal"]);
});

test("an empty plan passes when every job was skipped", () => {
  const nothing = { typecheck: false, contracts: false, specs: false, dotnet: false, shards: [] };
  deepEqual(notAsPlanned(needs({ typecheck: "skipped", workflow: "skipped" }, nothing)), []);
});
