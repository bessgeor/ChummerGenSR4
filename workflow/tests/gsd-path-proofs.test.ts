import { equal, match, notEqual, throws } from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import {
  codeSince, codeTree, codeTreeOfFiles, findProof, keepProof, proofProgram, proofVariable, taskCheck,
} from "../src/engine/proofs.js";
import { shell } from "./gsd-path-project.js";

const work = mkdtempSync(join(tmpdir(), "gsd-path-proofs-"));
after(() => rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const provenUtc = "2026-12-27T12:00:00Z";

function repository(name: string) {
  const folder = join(work, name);
  mkdirSync(folder);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: folder, encoding: "utf8" }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  const commit = () => {
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "x");
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  git("config", "core.autocrlf", "false");
  write("src/a.txt", "one\n");
  write(".gitignore", "out/\n");
  return { folder, git, write, commit, first: commit() };
}

test("the tree of the code tells every change but those of the engine's records", () => {
  const { folder, git, write, commit, first } = repository("trees");
  const tree = codeTree(folder, first);
  equal(codeTreeOfFiles(folder), tree);
  write(".project/tasks/T001.md", "status: in-progress\n");
  write("out/build.log", "built\n");
  equal(codeTreeOfFiles(folder), tree);
  const status = git("status", "--porcelain");
  write("src/b.txt", "new\n");
  const added = codeTreeOfFiles(folder);
  notEqual(added, tree);
  rmSync(join(folder, "src/b.txt"));
  // The worktree and what is staged there stay as they were.
  equal(git("status", "--porcelain"), status);
  equal(codeTreeOfFiles(folder), tree);
  rmSync(join(folder, "src/a.txt"));
  notEqual(codeTreeOfFiles(folder), tree);
  write("src/a.txt", "one\r\n");
  notEqual(codeTreeOfFiles(folder), tree);

  const second = commit();
  equal(codeTree(folder, second), codeTreeOfFiles(folder));
  equal(git("diff", "--name-only", first, codeSince(folder, first, second)), "src/a.txt");
  write(".project/tasks/T001.md", "status: done\n");
  write("src/a.txt", "three\n");
  equal(git("diff", "--name-only", second, codeSince(folder, second, commit())), "src/a.txt");
});

test("a task's check passes only with a proof of its kind for exactly the present code", () => {
  const { folder, write } = repository("a check");
  const proofs = join(work, "proofs of tasks");
  const run = () =>
    spawnSync(shell(), ["-c", taskCheck(["src/a.txt", "src/a b.txt"])], {
      cwd: folder,
      env: { ...process.env, [proofVariable]: proofProgram(proofs) },
      encoding: "utf8",
    });
  const refused = run();
  equal(refused.status, 1, refused.stderr);
  match(refused.stderr, /The checks of a task did not pass on exactly this code/);
  const tree = codeTreeOfFiles(folder);
  keepProof(proofs, { scope: "task", tree, of: "task T001", provenUtc });
  const passed = run();
  equal(passed.status, 0, passed.stderr);
  match(passed.stdout, /^Checked by the harness: task T001, tree [0-9a-f]{40}, 2026/);
  write("src/a.txt", "other\n");
  equal(run().status, 1);

  equal(findProof(proofs, "whole", tree), null);
  throws(() => keepProof(proofs, { scope: "task", tree: "../x", of: "", provenUtc }));
  // A file that was renamed by hand proves nothing for another tree.
  const other = "b".repeat(40);
  const text = readFileSync(join(proofs, `${tree}-task.json`), "utf8");
  writeFileSync(join(proofs, `${other}-task.json`), text);
  equal(findProof(proofs, "task", other), null);
});

test("without the harness the check fails, and a file it cannot name is refused", () => {
  const { folder } = repository("alone");
  const env = { ...process.env };
  delete env[proofVariable];
  notEqual(spawnSync(shell(), ["-c", taskCheck(["src/a.txt"])], { cwd: folder, env }).status, 0);
  throws(() => taskCheck(["it's.txt"]), /cannot name it's\.txt/);
});
