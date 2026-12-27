import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { problems, readOwnership, sidesOf } from "../ownership.mjs";
import { readCheckout } from "../plan.mjs";
import { isAlone, project, root } from "./checkouts.mjs";

const list = { harness: ["specs/", "tool/src/", "guide.md"], project: ["app/", "specs/app/"] };
const files = ["app/a.cs", "guide.md", "specs/app/spec.md", "specs/tool/spec.md", "tool/src/new/deep.ts"];

test("every tracked file is the harness's or the project's", () => {
  const list = readOwnership(root);
  const isElsewhere = (problem) => isAlone && list.project.some((entry) => problem === `${entry} covers no tracked file`);
  const wrong = problems([...readCheckout(root, project).files], list).filter((problem) => !isElsewhere(problem));
  deepEqual(wrong, [], "Say in ci/ownership.json whose it is, by its folder where there is one");
});

test("the longest entry decides, and a new file of a known folder needs none", () => {
  deepEqual(problems(files, list), []);
  deepEqual(files.map((file) => sidesOf(file, list).join()), ["project", "harness", "project", "harness", "harness"]);
});

test("a file on neither side or on both is found", () => {
  deepEqual(problems([...files, "tool/new/a.ts", "guide.md.txt"], list),
    ["tool/new/a.ts is on neither side", "guide.md.txt is on neither side"]);
  const both = { ...list, project: [...list.project, "guide.md"] };
  deepEqual(problems(files, both), ["guide.md is there twice: harness, project"]);
});

test("an entry that covers nothing or changes nothing is found", () => {
  deepEqual(problems(files, { ...list, project: [...list.project, "gone/"] }), ["gone/ covers no tracked file"]);
  deepEqual(problems(files, { ...list, harness: [...list.harness, "specs/tool/"] }),
    ["specs/tool/ says what a larger folder says already"]);
});

test("the parts of the app and of the harness are where they belong", () => {
  const side = (path) => sidesOf(path, readOwnership()).join();
  for (const path of ["Core/New.cs", "workflow/adapter.json", "parity/cases/new.json"]) equal(side(path), "project");
  for (const path of ["workflow/src/new.ts", "parity/src/New/New.cs", "ci/new.mjs"]) equal(side(path), "harness");
});
