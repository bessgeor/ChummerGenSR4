import { equal, match, ok, throws } from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { text } from "node:stream/consumers";
import { adapterPath } from "../src/adapter.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { isOwnProject, projectRoot, projectRootOf, projectVariable } from "../src/project-root.js";

const project = mkdtempSync(join(tmpdir(), "project-root-"));
after(() => rmSync(project, { recursive: true, force: true }));

/** Runs a command of the harness for the project a value of the variable names. */
async function command(source: string, args: readonly string[], named: string) {
  const started = spawn(
    process.execPath,
    ["--import", "tsx", join(harnessRoot, "workflow", "src", source), ...args],
    {
      cwd: harnessRoot,
      // No profile of this machine is read.
      env: { ...process.env, LOCALAPPDATA: project, [projectVariable]: named },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const ended = new Promise<number | null>((resolve) => started.once("close", resolve));
  const [out, errors] = await Promise.all([text(started.stdout), text(started.stderr)]);
  return { status: await ended, said: out + errors };
}

test("the project is the harness's own folder unless the variable names another", () => {
  equal(projectRoot, projectRootOf(process.env));
  equal(projectRootOf({}), harnessRoot);
  equal(projectRootOf({ [projectVariable]: "" }), harnessRoot);
  equal(projectRootOf({ [projectVariable]: project }), project);
  ok(isOwnProject(projectRootOf({ [projectVariable]: harnessRoot })));
  ok(!isOwnProject(project));
});

test("a project that is no full path or no folder is a setup error", () => {
  throws(() => projectRootOf({ [projectVariable]: "project" }), SetupError);
  throws(() => projectRootOf({ [projectVariable]: join(project, "gone") }), /which is no folder/);
  throws(() => projectRootOf({ [projectVariable]: adapterPath }), /which is no folder/);
});

test("a command reads the adapter and its records in the project's folder", async () => {
  const bare = await command("retro/retro-main.ts", ["counts"], project);
  equal(bare.status, 3);
  const missing = join(project, "workflow", "adapter.json");
  ok(bare.said.includes(`Setup error: ${missing} cannot be read`), bare.said);
  match((await command("retro/retro-main.ts", ["counts"], "project")).said, /must be a full path/);

  mkdirSync(join(project, "workflow"));
  copyFileSync(adapterPath, missing);
  const counted = await command("retro/retro-main.ts", ["counts"], project);
  equal(counted.status, 3);
  const store = join(project, "out", "workflow", "store.sqlite");
  ok(counted.said.includes(`There are no job records yet: ${store} does not exist.`), counted.said);

  const loop = ["--self-repair", "--resume", "loop-1"];
  const looked = await command("loop-driver/loop-main.ts", [...loop, "--no-dashboard"], project);
  equal(looked.status, 3);
  ok(looked.said.includes(join(project, "out", "loop", "loop-1")), looked.said);
});
