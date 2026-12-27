import { deepEqual, equal } from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { isRefused, originProblems, proposalOrigins } from "../change-origin.mjs";

/** A repository with one commit on `main` and helpers that commit on the branch checked out. */
function repository(context, { withRule = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "change-origin-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const identity = ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false"];
  const git = (...args) => execFileSync("git", [...identity, ...args], { cwd: root, encoding: "utf8", env }).trim();
  const write = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  let count = 0;
  const commit = (message, files = {}) => {
    write("count.txt", `${count++}\n`);
    for (const [file, text] of Object.entries(files)) write(file, text);
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  commit("Start", withRule ? { "ci/change-origin.mjs": "\n" } : {});
  git("switch", "-q", "-c", "work");
  const problems = (...known) => originProblems({ root, head: "HEAD", known: known.length === 0 ? ["main"] : known });
  return { root, git, commit, problems };
}

const said = "Work\n\nChange-Origin: explicit";

test("a commit says its origin among other trailers", (context) => {
  const { commit, problems } = repository(context);
  commit("Work\n\nWhy.\n\nCo-Authored-By: A <a@example.com>\nChange-Origin: explicit\nSession: x");
  commit("Work\n\nLoop-Cases: disc-1\nChange-Origin: evolution");
  deepEqual(problems(), []);
});

test("a commit without its origin, with another value, with two or with one outside the trailers is named", (context) => {
  const { commit, problems } = repository(context);
  const messages = ["None", "Other\n\nChange-Origin: both", "Two\n\nChange-Origin: explicit\nChange-Origin: evolution", "Apart\n\nChange-Origin: explicit\n\nCo-Authored-By: A <a@example.com>"];
  const ids = messages.map((message) => commit(message).slice(0, 8));
  deepEqual(problems().map(({ subject, missing }) => [subject, missing]),
    [[`Commit ${ids[0]} (None)`, true], [`Commit ${ids[1]} (Other)`, false], [`Commit ${ids[2]} (Two)`, false], [`Commit ${ids[3]} (Apart)`, true]]);
});

test("commits from before the rule are left alone, also after the rule was merged into their branch", (context) => {
  const { git, commit, problems } = repository(context, { withRule: false });
  commit("Old", { "openspec/changes/old/proposal.md": "# Old\n" });
  git("switch", "-q", "main");
  commit("Rule", { "ci/change-origin.mjs": "\n", "count.txt": "0\n" });
  git("switch", "-q", "work");
  git("merge", "-q", "-X", "ours", "--no-edit", "main");
  deepEqual(problems(), []);
  const id = commit("New").slice(0, 8);
  deepEqual(problems().map(({ subject }) => subject), [`Commit ${id} (New)`]);
});

test("a project that names its harness knows the rule, too", (context) => {
  const { root, git, commit, problems } = repository(context, { withRule: false });
  commit("Old", { "workflow/harness-version.json": "{}\n" });
  deepEqual(problems(), []);
  const id = commit("New").slice(0, 8);
  deepEqual(problems().map(({ subject }) => subject), [`Commit ${id} (New)`]);
  const script = join(import.meta.dirname, "..", "change-origin.mjs");
  const checked = spawnSync(process.execPath, [script, "--repository", root, "--head", git("rev-parse", "HEAD"), "--known", "main"], { encoding: "utf8" });
  deepEqual([checked.status, checked.stdout.includes(`Commit ${id}`)], [1, true]);
});

test("neither a merge nor what it brings in from the default branch counts", (context) => {
  const { git, commit, problems } = repository(context);
  git("switch", "-q", "-c", "base");
  commit(said);
  git("switch", "-q", "main");
  commit("Somebody else's", { "count.txt": "x\n" });
  git("switch", "-q", "-C", "work", "base");
  commit(said);
  git("merge", "-q", "-X", "ours", "--no-edit", "main");
  deepEqual(problems("base", "main"), []);
  equal(problems("base").length, 1);
});

test("a proposal says its origin before its first section, and is read at the head, also once archived", (context) => {
  const { root, git, commit, problems } = repository(context);
  commit(said, { "openspec/changes/one/proposal.md": "# One\n\n## Why\n\nOrigin: explicit\n", "openspec/changes/two/proposal.md": "# Two\n\nOrigin: explicit\n\n## Why\n" });
  deepEqual(problems().map(({ subject, missing }) => [subject, missing]), [["openspec/changes/one/proposal.md", true]]);
  mkdirSync(join(root, "openspec/changes/archive"));
  renameSync(join(root, "openspec/changes/one"), join(root, "openspec/changes/archive/2026-01-02-one"));
  commit(said);
  deepEqual(problems().map(({ subject }) => subject), ["openspec/changes/archive/2026-01-02-one/proposal.md"]);
  commit(said, { "openspec/changes/archive/2026-01-02-one/proposal.md": "# One\r\n\r\nOrigin: evolution\r\n\r\n## Why\r\n" });
  deepEqual(problems(), []);
  git("rm", "-qr", "openspec");
  commit(said);
  deepEqual(problems(), []);
});

test("archiving a change from before the rule asks nothing of it", (context) => {
  const { root, git, commit, problems } = repository(context);
  git("switch", "-q", "main");
  commit("Old", { "openspec/changes/old/proposal.md": "# Old\n\n## Why\n\nSome text.\n" });
  git("switch", "-q", "-C", "work");
  mkdirSync(join(root, "openspec/changes/archive"));
  renameSync(join(root, "openspec/changes/old"), join(root, "openspec/changes/archive/2026-01-02-old"));
  commit(said);
  deepEqual(problems(), []);
});

test("a proposal's origin may be given twice only by mistake", () => {
  deepEqual(proposalOrigins("# A\n\nOrigin: explicit\nOrigin: evolution\n\n## Why\n"), ["explicit", "evolution"]);
});

test("a running harness that does not know the rule is warned, and one that says nonsense is refused", () => {
  equal(isRefused({ missing: true }, "loop-cases/disc-1"), false);
  equal(isRefused({ missing: false }, "loop-cases/disc-1"), true);
  equal(isRefused({ missing: true }, "claude/loop-starts"), true);
});
