// Fails when a task of the harness's planner is no task file of GSD Path: its own checker reads one that our code writes.
//   node --import tsx ci/task-format.mjs
//
// The checker comes from the package registry, in the one version and with the one content we looked through. It runs on a
// scratch repository, without this machine's environment. GSD Path itself is not installed, neither here nor on a machine
// that runs the harness.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readGoal } from "../workflow/src/goal/goal-file.ts";
import { validatePlan } from "../workflow/src/goal/goal-schemas.ts";
import { taskFile } from "../workflow/src/goal/goal-task.ts";

const packageName = "@opengsd/gsd-path@1.7.1";
const sha512 = "FX9MaesP/7t0GloLFMda5bHqY8XAJWrex3JBk9gsezy1PlxJ4cFWB+/hxGxwy3Zv+fhFOP5AX9Bur7uIv1i+CQ==";

const checkout = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const goal = readGoal(checkout, "character-model");
const { project } = goal.acceptance.tests[0];

/** A plan with all that can trip a reader of front matter and sections. */
const plan = {
  outcome: "task",
  reason: "It opens the way: \"loading\" #1 leaves the model.\n## Verify\nis no section here.",
  title: "Move loading: \"first\" part # one",
  instructions: ["Move it out of `Core/Model.cs`\n# into a class of its own.", "Keep the order of what is saved."],
  serves: ["SC1"],
  acceptance: ["The model has no method that loads.", "Saved characters stay the same."],
  tests: [{ project, name: "Chummer.Tests.ModelTests.Loads" }, { project, name: "Chummer.Tests.ModelTests+Inner.Saves" }],
  files: ["Core/Model.cs", "Core/Loading/"],
  preparatory: false,
  cases: ["build-a@one#two"],
  roadmap: [],
};

const folder = mkdtempSync(join(tmpdir(), "task-format-"));
try {
  const errors = validatePlan(plan, goal, plan.cases, true);
  if (errors.length > 0) throw new Error(`The harness refuses the plan: ${errors.join("; ")}`);

  const [{ filename }] = JSON.parse(execFileSync("npm", ["pack", packageName, "--json", "--silent"], { cwd: folder, encoding: "utf8" }));
  const archive = join(folder, filename);
  const found = createHash("sha512").update(readFileSync(archive)).digest("base64");
  if (found !== sha512) throw new Error(`${packageName} has another content than the one we looked through: ${found}`);
  execFileSync("tar", ["-xzf", archive, "-C", folder]);

  const repository = join(folder, "repository");
  const environment = { PATH: process.env.PATH, HOME: folder };
  const git = (...args) => execFileSync("git", ["-c", "user.name=CI", "-c", "user.email=ci@example.test", ...args], { cwd: repository, encoding: "utf8", env: environment });
  mkdirSync(dirname(join(repository, project)), { recursive: true });
  writeFileSync(join(repository, project), "<Project/>\n");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "Start");
  const base = git("rev-parse", "HEAD").trim();
  const tasks = join(repository, ".project", "tasks");
  mkdirSync(tasks, { recursive: true });
  /** What GSD Path's checker says of a plan's task: null when it accepts it. */
  const verdict = (task) => {
    writeFileSync(join(tasks, "T001.md"), taskFile(goal, 1, task));
    const run = spawnSync("python3", [join(folder, "package", "scripts", "check_task_briefs.py"), "--repo", repository, "--base", base], { encoding: "utf8", env: environment });
    if (run.error !== undefined) throw run.error;
    return run.status === 0 ? null : run.stderr.trim();
  };
  const refused = verdict(plan);
  if (refused !== null) throw new Error(`GSD Path refuses our task: ${refused}`);
  // A checker that accepts everything would say nothing.
  if (!/Verify must contain/.test(verdict({ ...plan, tests: [] }) ?? "")) throw new Error("GSD Path accepts a task without a check, or its checker did not run.");
  console.log(`A task of the harness is a task file of ${packageName}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
