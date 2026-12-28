import { deepEqual, equal, match, ok, rejects } from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  checkedPackage, gsdPathEnvironment, gsdPathVersion, openGsdPath,
} from "../src/engine/gsd-path.js";
import { proofProgram } from "../src/engine/proofs.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { outsideScope } from "../src/self/self-scope.js";

const work = mkdtempSync(join(tmpdir(), "gsd-path-"));
after(() => rmSync(work, { recursive: true, force: true }));
const folders = { home: join(work, "home"), worktrees: join(work, "worktrees"), proofs: join(work, "proofs") };
const python = process.platform === "win32" ? "python" : "python3";

/** A small git repository on the branch GSD Path expects. */
function repository(name: string): string {
  const folder = join(work, name);
  mkdirSync(folder);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: folder });
  git("init", "-q", "-b", "gsd-path/M001");
  const author = ["-c", "user.name=test", "-c", "user.email=test@example.invalid"];
  git(...author, "commit", "-q", "--allow-empty", "-m", "base");
  return folder;
}

test("the lock file holds the hash of the version that was read", () => {
  const lock = JSON.parse(readFileSync(join(harnessRoot, "package-lock.json"), "utf8"));
  equal(lock.packages.workflow.dependencies["@opengsd/gsd-path"], gsdPathVersion);
  const locked = lock.packages["node_modules/@opengsd/gsd-path"];
  equal(locked.version, "1.7.1");
  equal(
    locked.integrity,
    "sha512-FX9MaesP/7t0GloLFMda5bHqY8XAJWrex3JBk9gsezy1PlxJ4cFWB+/hxGxwy3Zv+fhFOP5AX9Bur7uIv1i+CQ==",
  );
  equal(locked.hasInstallScript, undefined);
});

test("a missing, changed or added file of the package is a setup error", async () => {
  await rejects(checkedPackage(join(work, "nowhere")), /is not installed in .*run npm ci/);

  const copy = join(work, "copy", "node_modules", "@opengsd", "gsd-path");
  cpSync(await checkedPackage(), copy, { recursive: true });
  const root = join(work, "copy");
  equal(await checkedPackage(root), copy);

  const script = join(copy, "skills", "gsd-path-build", "scripts", "dispatch_driver.py");
  const published = readFileSync(script);
  const refused = (error: unknown) =>
    error instanceof SetupError && error.message.includes(copy);
  writeFileSync(script, `${published.toString("utf8")}\n# changed\n`);
  await rejects(checkedPackage(root), refused);
  rmSync(script);
  await rejects(checkedPackage(root), refused);
  writeFileSync(script, published);
  equal(await checkedPackage(root), copy);
  writeFileSync(join(copy, "skills", "gsd-path-build", "scripts", "json.py"), "");
  await rejects(checkedPackage(root), refused);
  rmSync(join(copy, "skills", "gsd-path-build", "scripts", "json.py"));

  const description = join(copy, "package.json");
  const text = readFileSync(description, "utf8").replace('"version": "1.7.1"', '"version": "1.8.0"');
  writeFileSync(description, text);
  await rejects(checkedPackage(root), /holds GSD Path 1\.8\.0, not 1\.7\.1/);
});

test("a script sees no key, no outside review and no home of the user", () => {
  const environment = gsdPathEnvironment(
    {
      Path: "programs", HOME: "user", UserProfile: "user", ANTHROPIC_API_KEY: "a",
      anthropic_auth_token: "b", CLAUDE_CODE_USE_BEDROCK: "1", TYPESAFE_API_KEY: "c",
      GH_TOKEN: "d", GSD_PATH_JEV: "1", PYTHONPATH: "elsewhere", GSD_PATH_BASH: "bash",
    },
    folders,
    "user",
  );
  const { GIT_CONFIG_COUNT, ...others } = environment;
  equal(GIT_CONFIG_COUNT, "4");
  const shown = Object.entries(others).filter(([name]) => !/^GIT_(?:ATTR|CONFIG_[KV])/.test(name));
  deepEqual(Object.fromEntries(shown), {
    Path: "programs", GSD_PATH_BASH: "bash", HOME: folders.home, USERPROFILE: folders.home,
    GSD_PATH_WORKTREE_ROOT: folders.worktrees, GIT_CONFIG_GLOBAL: join("user", ".gitconfig"),
    PYTHONUTF8: "1", GIT_OPTIONAL_LOCKS: "0", HARNESS_CHECK: proofProgram(folders.proofs),
  });
  const own = gsdPathEnvironment({ GIT_CONFIG_GLOBAL: "mine" }, folders, "user");
  equal(own["GIT_CONFIG_GLOBAL"], "mine");
});

test("git changes no line end in what the scripts take in", () => {
  const project = repository("line-ends");
  const env = gsdPathEnvironment(process.env, folders);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: project, env });
  git("config", "core.autocrlf", "true");
  writeFileSync(join(project, "new.cs"), "one\r\ntwo\r\n");
  git("add", "new.cs");
  equal(git("cat-file", "blob", ":new.cs").toString("utf8"), "one\r\ntwo\r\n");
});

test("the user's own settings for GSD Path do not count", async () => {
  const user = join(work, "user");
  mkdirSync(join(user, ".gsd-path"), { recursive: true });
  writeFileSync(join(user, ".gsd-path", "config.json"), '{"integration":"pull-request"}');
  const skills = join(await checkedPackage(), "skills");
  const script = join(skills, "gsd-path", "scripts", "path_config.py");
  const integration = (env: NodeJS.ProcessEnv) => {
    const shown = spawnSync(python, ["-B", script, "--scope", "user", "show"], {
      env, encoding: "utf8",
    });
    equal(shown.status, 0, shown.stderr);
    return JSON.parse(shown.stdout).settings.integration.value;
  };
  const users = { ...process.env, HOME: user, USERPROFILE: user };
  equal(integration(users), "pull-request");
  equal(integration(gsdPathEnvironment(users, folders, user)), "direct");
});

test("scripts of the installed package run and leave it as it was", async () => {
  const project = repository("project");
  const engine = await openGsdPath(folders);
  const helped = await engine.run("dispatch", ["--help"], project);
  equal(helped.status, 0, helped.stderr);
  match(helped.stdout, /round/);

  const refused = await engine.run("workflow", ["route", "--repo", project], project);
  equal(refused.status, 1);
  equal(JSON.parse(refused.stdout).status, "blocked");
  match(refused.stderr + refused.stdout, /project directory must be real/);
  for (const script of ["state", "isolation"] as const)
    equal((await engine.run(script, ["--help"], project)).status, 0);
  ok(await checkedPackage());
});

test("a script that cannot start or is stopped is a setup error", async () => {
  const project = repository("stopped");
  const missing = await openGsdPath(folders, { python: join(work, "no-python") });
  await rejects(missing.run("state", ["--help"], project), /cannot start .*no-python/);

  const engine = await openGsdPath(folders);
  const stop = new AbortController();
  const running = engine.run("dispatch", ["--help"], project, stop.signal);
  stop.abort();
  await rejects(running, (error) => error instanceof SetupError && /was stopped/.test(error.message));
});

test("the loop cannot change how the engine is run", () => {
  const files = [
    ...["gsd-path", "task-desk", "task-command", "task-work"].map(
      (name) => `workflow/src/engine/${name}.ts`,
    ),
    ...["", "-desk", "-rounds"].map((name) => `workflow/tests/gsd-path${name}.test.ts`),
  ];
  const file = {
    change: "modified", before: null, after: null, added: 1, removed: 0, binary: false,
  } as const;
  const patch = {
    files: files.map((path) => ({ path, ...file })),
    others: [], text: "", added: 2, removed: 0,
  };
  for (const reach of ["repair", "proposal", "ability"] as const)
    deepEqual(outsideScope(patch, reach), files);
});
