import { deepStrictEqual, match, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { adapter } from "../src/adapter.js";
import { harnessRoot } from "../src/harness-root.js";
import { trialCount } from "../src/loop-driver/count-trial.js";
import { projectRoot } from "../src/project-root.js";
import { processNode } from "../src/self/self-checks.js";
import { scratch } from "./diagnosis-fixtures.js";
import { formTree, writeRun } from "./inventory-fixtures.js";

const caseName = "build-a@ability-trial";
const app = adapter.compiledFolders[0]!;

/** A project in a repository of its own, whose one form has a button. */
function project(): string {
  const folder = scratch("workflow-count-project-");
  const files = {
    [`${app}/frmCreate.Designer.cs`]: [
      "partial class frmCreate",
      "{",
      "    private void InitializeComponent()",
      "    {",
      "        this.cmdTwist.Click += new System.EventHandler(this.cmdTwist_Click);",
      "        this.Name = \"frmCreate\";",
      "    }",
      "    private System.Windows.Forms.Button cmdTwist;",
      "}",
    ],
    [`${app}/frmCreate.cs`]: [
      "public partial class frmCreate : Form",
      "{",
      "    private void cmdTwist_Click(object sender, EventArgs e) { }",
      "}",
    ],
    "parity/inventory/scope.json": [
      JSON.stringify({
        classes: { frmCreate: { scope: "active", reason: "the form" } },
        deferredEvents: {},
      }),
    ],
  };
  for (const [path, lines] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), `${lines.join("\n")}\n`);
  }
  mkdirSync(join(folder, "workflow"));
  cpSync(join(projectRoot, "workflow", "adapter.json"), join(folder, "workflow", "adapter.json"));
  const git = (args: readonly string[]) => execFileSync("git", args, { cwd: folder });
  git(["init", "-q"]);
  git(["add", "."]);
  git(["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "The app"]);
  return folder;
}

/** A source tree of the harness as a change of it has one. */
function changedTree(): string {
  const tree = scratch("workflow-count-tree-");
  const parts = ["package.json", "workflow/package.json", "workflow/tsconfig.json", "workflow/src", "contracts"];
  for (const path of parts) cpSync(join(harnessRoot, path), join(tree, path), { recursive: true });
  symlinkSync(join(harnessRoot, "node_modules"), join(tree, "node_modules"), "junction");
  return tree;
}

test("the changed program measures what the trial of an ability shows of the project's app", async () => {
  const folder = scratch("workflow-count-");
  const actions = ["capture:before", "click:cmdTwist", "capture:after"];
  const tree = formTree("Skills", null, [["cmdTwist", 4]]);
  const runFolder = writeRun(folder, "20261228T020000Z-0000aaaa", [
    {
      case: caseName,
      actions: actions.map((action) => ({ action, outcome: "performed" })),
      captures: ["before", "after"].map((capture) => ({ capture, outcome: "performed", tree })),
    },
  ]);
  const count = trialCount(project(), harnessRoot, processNode());
  const request = { tree: changedTree(), caseFile: join(folder, "trial.json"), runFolder };

  const shown = await count({ ...request, caseName });
  deepStrictEqual(shown, { covered: ["frmCreate.cmdTwist", "frmCreate.cmdTwist.Click"] });

  const other = await count({ ...request, caseName: "build-b" });
  ok("problem" in other);
  match(other.problem, /The run has no case build-b/);
});
