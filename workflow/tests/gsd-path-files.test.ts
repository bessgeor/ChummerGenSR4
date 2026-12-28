import { deepEqual, equal, match, notEqual, throws } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { planOf, readTask } from "../src/engine/engine-files.js";
import { keepReview, reviewCommand, waveReview } from "../src/engine/wave-review.js";
import { scratch } from "./diagnosis-fixtures.js";

const text = (front: string, body: string) => `---\n${front}\n---\n\n${body}`;
const source = text(
  'id: T001\ntitle: "Move the loading"\nwave: 1\ndeps: []\nstatus: done\nfiles:\n  - Core/A.cs\n' +
    "tests:\n  - tests/Unit.csproj#Unit.Tests.Loads\ncases:\n  - build-alpha\npreparatory: false",
  "## Context\n\nIt loads.\n\n## Approach\n\n- Move it\n  out.\n- Keep the rest.\n\n" +
    "## Interface contract\n\n- None\n\n## Intent coverage\n\n- SC1\n\n" +
    "## Acceptance criteria\n\n1. Nothing loads\n   there.\n2. It builds.\n",
);
const repair = text(
  "id: T002\ntitle: Fix wave 1\nwave: 2\ndeps: [T001]\nstatus: pending\nfiles:\n  - Core/A.cs",
  "## Context\n\nA repair.\n\n## Approach\n\n- Fix only that.\n\n## Intent coverage\n\n- None\n\n" +
    "## Acceptance criteria\n\n1. Nothing loads there.\n\n## Review findings\n\n### t001_ac1\n" +
    "Criterion: Nothing loads there.\n- Nothing loads there. — found: tests: it fails\n",
);

test("a task's file is read as the plan its developer gets, with any line ends", () => {
  const task = readTask("T001-move.md", source);
  deepEqual(readTask("T001-move.md", source.replaceAll("\n", "\r\n")), task);
  equal(task.title, "Move the loading");
  deepEqual(task.plan.instructions, ["Move it out.", "Keep the rest."]);
  deepEqual(task.acceptance, ["Nothing loads there.", "It builds."]);
  deepEqual(task.plan.tests, [{ project: "tests/Unit.csproj", name: "Unit.Tests.Loads" }]);
  deepEqual([task.interface, task.serves, task.plan.preparatory], [[], ["SC1"], false]);
  throws(() => readTask("T003-x.md", "no front matter"), /T003-x\.md has no front matter/);
});

test("the comments of GSD Path's template in a task's file are no part of its values", () => {
  const commented = source
    .replace('title: "Move the loading"', 'title: "Move the loading" # a title')
    .replace("wave: 1", "wave: 1   # the wave")
    .replace("deps: []", "deps: []            # task ids")
    .replace("files:\n  - Core/A.cs", "files:              # every file\n  - Core/A.cs # moved")
    .replace("status: done", "status: done     # orchestrator-owned: it's set there");
  deepEqual(readTask("T001-move.md", commented), readTask("T001-move.md", source));
  const titled = (title: string) => source.replace('"Move the loading"', title);
  equal(readTask("T001-move.md", titled('"Fix #3 of C# code"')).title, "Fix #3 of C# code");
  equal(readTask("T001-move.md", titled("Split C# code # now")).title, "Split C# code");
  equal(readTask("T001-move.md", titled("Don't load # now")).title, "Don't load");
});

test("a repair asks for what the review found, with the tests and cases of its sources", () => {
  const tasks = [readTask("T001-move.md", source), readTask("T002-fix-wave-1-cycle-1.md", repair)];
  const plan = planOf(tasks, "T002");
  deepEqual(plan.instructions, ["Nothing loads there. — found: tests: it fails"]);
  deepEqual(plan.cases, ["build-alpha"]);
  deepEqual(plan.tests, tasks[0]!.plan.tests);
  equal(plan.preparatory, true);
});

test("a refusal is laid to the tasks whose files it names", () => {
  const task = readTask("T001-move.md", source);
  const other = { ...task, id: "T002", files: ["Core/B.cs"] };
  const refused = (said: string) =>
    waveReview({
      wave: 1,
      cycle: 1,
      depth: "full",
      tasks: [task, other],
      criteria: ["The model loads nothing."],
      problem: { source: "build", text: said, folders: [] },
    });
  const named = refused("Core\\B.cs(3): List<int> is unknown\nand more");
  match(named, /^## T001 — Move the loading: pass$/m);
  match(named, /^## T002 — Move the loading: fail$/m);
  match(named, /build: Core\\B\.cs\(3\): List‹int› is unknown and more$/m);
  // Laid to both: the criterion they serve fails, so that one repair may change both files.
  const unnamed = refused("a test fails");
  match(unnamed, /^### SC1 — The model loads nothing\.: fail$/m);
  equal(/^## T\d+ .*: fail$/m.test(unnamed), false);
});

test("the reviewer's command hands over the verdict on exactly the commit it is asked about", () => {
  const folder = scratch("reviews-");
  mkdirSync(folder, { recursive: true });
  const checked = "a".repeat(40);
  const task = readTask("T001-move.md", source);
  const criteria = ["The model loads nothing."];
  keepReview(folder, checked, {
    wave: 1, cycle: 2, depth: "full", tasks: [task], criteria, problem: null,
  });
  const output = join(folder, "sidecar", "wave-1.cycle2.md");
  const ask = (base: string) =>
    spawnSync(reviewCommand(folder), {
      shell: true,
      encoding: "utf8",
      input:
        "You are the reviewer for GSD Path wave 1, cycle 2; logical task name review. Mode: wave.\n" +
        `Your verify sidecar root: x on branch y at the recorded review base ${base}.\n` +
        `Write exactly this output file: ${output}\n`,
    });
  notEqual(ask("b".repeat(40)).status, 0);
  equal(ask(checked).stdout.trim(), "Wave verdict: pass");
  match(readFileSync(output, "utf8"), /^## T001 — Move the loading: pass$/m);
});
