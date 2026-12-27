import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { processBranchGit } from "../src/git/branch-git.js";
import type { GoalFile } from "../src/goal/goal-file.js";
import { goalRecordPath, goalSha256 } from "../src/goal/met-goal.js";
import * as folders from "../src/loop-driver/goal-folders.js";
import { loopPaths, writeLoopDocument, type LoopStatus } from "../src/loop-driver/loop-document.js";
import { workflowPaths } from "../src/paths.js";
import { scratch } from "./diagnosis-fixtures.js";
import { fixtureGoal } from "./goal-fixtures.js";
import { publishingRepository } from "./publication-fixtures.js";

/** A project whose goals were approved in the given order; the value is their areas. */
function project(areas: Record<string, string[]>, more: Record<string, Partial<GoalFile>> = {}) {
  const root = join(scratch("workflow-goal-folders-"), "project");
  const goals = new Map<string, GoalFile>();
  const write = (path: string, value: unknown) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(value));
  };
  for (const [index, name] of Object.keys(areas).entries()) {
    const approved = { date: "2026-12-27", pullRequest: index + 1 };
    const goal = { ...fixtureGoal, name, areas: areas[name]!, approved, ...more[name] } as GoalFile;
    goals.set(name, goal);
    write(`workflow/goals/${name}.json`, goal);
  }
  const loop = (goal: string, loopId: string, status: LoopStatus) => {
    const path = loopPaths(folders.goalFolder(root, goal)).document(loopId);
    mkdirSync(dirname(path), { recursive: true });
    writeLoopDocument(path, {
      schemaVersion: 1,
      loopId,
      startedUtc: loopId,
      options: { arguments: [], maxRuns: null },
      status,
      iterations: [],
      threads: [],
    });
  };
  const meet = (name: string) =>
    write(goalRecordPath(name), {
      schemaVersion: 1,
      goal: name,
      goalSha256: goalSha256(goals.get(name)!),
      thread: "t",
      metUtc: "2026-12-27T10:00:00Z",
    });
  return { root, paths: workflowPaths(root), loop, meet };
}

test("the goals beside the loop are those whose files no goal before them may touch", () => {
  const areas = { model: ["Core/"], tool: ["tools/"], deep: ["Core/Data/"], page: ["site/"] };
  const { root, paths, loop } = project(areas);
  deepStrictEqual(folders.goalsForLoop(paths), ["model", "tool", "deep", "page"]);
  deepStrictEqual(folders.goalsBeside(paths, "model"), ["tool", "page"]);
  // The one approved first gets the files, also while the loop works on another.
  deepStrictEqual(folders.goalsBeside(paths, "tool"), ["model", "page"]);

  folders.claim(root, "model", new Date());
  deepStrictEqual(folders.goalsForLoop(paths), ["tool", "page"]);
  deepStrictEqual(folders.goalsBeside(paths, "tool"), ["model", "page"]);
  loop("model", "loop-1", "running");
  deepStrictEqual(folders.goalsForLoop(paths), ["tool", "page"]);
  loop("model", "loop-2", "converged");
  // It got no further: a person has to look, and its files are free.
  deepStrictEqual(folders.goalsForLoop(paths), ["tool", "deep", "page"]);
  folders.unclaim(root, "model");
  deepStrictEqual(folders.goalsForLoop(paths), ["model", "tool", "deep", "page"]);
});

test("a goal gets a folder once the repository says that the one before it was met", () => {
  const { paths, meet } = project(
    { first: ["a/"], tool: ["tools/"], next: ["b/"] },
    { next: { after: "first" } },
  );
  deepStrictEqual(folders.goalsBeside(paths, "tool"), ["first"]);
  const local = join(paths.workflowFolder, "goals", "first-met.json");
  meet("first");
  mkdirSync(dirname(local), { recursive: true });
  deepStrictEqual(folders.goalsBeside(paths, "tool"), ["next"]);
});

test("a goal's folder is a clone of its own that takes in what the default branch has", () => {
  const { folder, plain, onMain } = publishingRepository({ "a.txt": "a\n", "package.json": "{}\n" });
  const installed: string[] = [];
  const tools = { git: processBranchGit, install: (at: string) => void installed.push(at) };
  const base = () => plain("rev-parse", "main");
  const made = folders.prepareFolder(folder, "model", base, tools);
  equal(made, folders.goalFolder(folder, "model"));
  const own = (...args: string[]) =>
    execFileSync("git", args, { cwd: made, encoding: "utf8" }).trim();
  equal(own("symbolic-ref", "--short", "HEAD"), "goal/model");
  equal(own("remote", "get-url", "origin"), plain("remote", "get-url", "origin"));
  equal(own("config", "user.email"), "test@example.test");
  equal(own("status", "--porcelain"), "");
  equal(own("rev-parse", "HEAD"), base());
  equal(installed.length, 1);
  // It is made once, and stays as it is.
  writeFileSync(join(made, "note.txt"), "n");
  folders.prepareFolder(folder, "model", () => "none", tools);
  ok(existsSync(join(made, "note.txt")));

  const take = () => {
    own("fetch", "-q", "origin", "main");
    return folders.takeIn(made, own("rev-parse", "FETCH_HEAD"), tools);
  };
  equal(take(), false);
  onMain({ "b.txt": "b\n" });
  equal(take(), true);
  equal(readFileSync(join(made, "b.txt"), "utf8"), "b\n");
  equal(installed.length, 1);
  onMain({ "package.json": '{"a":1}\n' });
  take();
  deepStrictEqual(installed.slice(1), [made]);

  writeFileSync(join(made, "a.txt"), "here\n");
  own("commit", "-qam", "A step");
  onMain({ "a.txt": "there\n" });
  const head = own("rev-parse", "HEAD");
  throws(take, /could not be merged/);
  equal(own("rev-parse", "HEAD"), head);
  equal(own("status", "--porcelain", "--untracked-files=no"), "");
});
