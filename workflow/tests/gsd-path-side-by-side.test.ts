import { deepEqual, equal } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { changed } from "./goal-fixtures.js";
import { after, build, first, second, third } from "./gsd-path-build.js";
import { file, good } from "./gsd-path-wave.js";

/** Where GSD Path has a task built: `serial` for one that has a round for itself. */
function modeOf(project: string, task: string): string {
  const options = { cwd: project, encoding: "utf8" } as const;
  const common = execFileSync("git", ["rev-parse", "--git-common-dir"], options).trim();
  const names = readdirSync(resolve(project, common), { recursive: true, encoding: "utf8" });
  const state = names.find((name) => /attempt-1.state\.json$/.test(name) && name.includes(task))!;
  return (JSON.parse(readFileSync(resolve(project, common, state), "utf8")) as { mode: string }).mode;
}

test("tasks that change files of the same earlier task are built side by side", async () => {
  const modes = new Map<string, string>();
  let project = "";
  const all = [file, second, third];
  const later = (id: string, path: string) => ({ ...after, id, files: [path] });
  const run = await build([{ ...first, files: all }, later("T002", second), later("T003", third)], {
    "goal-dev": (call, attempt) => {
      const named = all.filter((path) => call.prompt.includes(path));
      const text = `class C${attempt} { }\r\n`;
      if (named.length === 3) return changed({ [file]: good, [second]: text, [third]: text })(call);
      const task = named[0] === second ? "T002" : "T003";
      modes.set(task, modeOf(project, task));
      return changed({ [named[0]!]: `class ${task} { }\r\n` })(call);
    },
  });
  project = run.project;
  const end = await run.start();
  equal(end.reason, null);
  equal(modes.size, 2);
  equal([...modes.values()].includes("serial"), false);
  // Both changes are in the combined result, which all checks ran on.
  const { step } = end.built!.goal;
  const show = (path: string) =>
    execFileSync("git", ["show", `${step!.tip}:${path}`], { cwd: project, encoding: "utf8" }).trim();
  deepEqual([show(second), show(third)], ["class T002 { }", "class T003 { }"]);
});
