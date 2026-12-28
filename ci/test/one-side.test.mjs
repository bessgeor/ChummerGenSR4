import { deepEqual, equal, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { keepSide } from "../one-side.mjs";
import { trackedFiles } from "../ownership.mjs";

test("a checkout keeps the files of one side, and one with changes is left alone", () => {
  const root = mkdtempSync(join(tmpdir(), "one-side-"));
  try {
    const files = {
      "ci/ownership.json": JSON.stringify({ harness: ["ci/", "tool/"], project: ["app/", "tool/data/"] }),
      "app/a.cs": "a", "tool/run.ts": "b", "tool/data/case.json": "c",
    };
    const write = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    for (const [path, text] of Object.entries(files)) write(path, text);
    const git = (...args) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", ...args], { cwd: root, stdio: "ignore" });
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "all");
    const left = () => Object.keys(files).filter((path) => existsSync(join(root, path)));

    throws(() => keepSide(root, "both"), /A side is harness or project/);
    write("app/a.cs", "changed");
    throws(() => keepSide(root, "harness"), /has uncommitted changes/);
    equal(left().length, 4);

    write("app/a.cs", "a");
    equal(keepSide(root, "harness"), 2);
    deepEqual(left(), ["ci/ownership.json", "tool/run.ts"]);
    equal(existsSync(join(root, "app")), false);
    git("checkout", "-q", "--", ".");
    equal(keepSide(root, "project"), 2);
    deepEqual(left(), ["app/a.cs", "tool/data/case.json"]);

    // Of two checkouts each gives its own side, also when it holds more.
    const here = (project) => [...trackedFiles(root, project)].map(([file, { root: folder }]) => `${folder === root ? "" : "other:"}${file}`).sort();
    deepEqual(here(root), Object.keys(files).sort());
    git("checkout", "-q", "--", ".");
    const other = join(root, "other");
    execFileSync("git", ["clone", "-q", root, other], { stdio: "ignore" });
    deepEqual(here(other), ["ci/ownership.json", "other:app/a.cs", "other:tool/data/case.json", "tool/run.ts"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
