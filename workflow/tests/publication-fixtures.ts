import { equal } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { processBranchGit } from "../src/git/branch-git.js";
import type { GateState, PullRequest } from "../src/publication/pull-request-host.js";
import { scratch } from "./diagnosis-fixtures.js";

function write(folder: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
}

/** A repository with a bare `origin` whose default branch is `main`, the loop's branch `loop/x`, and a GitHub that answers from memory. */
export function publishingRepository(files: Record<string, string>, options: { gate?: (commit: string) => GateState; log?: string } = {}) {
  const root = scratch("workflow-publication-");
  const origin = join(root, "origin.git");
  const folder = join(root, "repository");
  const plain = (...args: string[]) => execFileSync("git", args, { cwd: folder, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  mkdirSync(folder);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  plain("init", "-q", "-b", "main");
  for (const [key, value] of [["user.name", "Test"], ["user.email", "test@example.test"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"]]) plain("config", key!, value!);
  plain("remote", "add", "origin", origin);
  const commit = (files: Record<string, string>, message: string) => {
    write(folder, files);
    plain("add", "-A");
    plain("commit", "-q", "-m", message);
    return plain("rev-parse", "HEAD");
  };
  commit(files, "Start");
  plain("push", "-q", "origin", "main");
  plain("switch", "-q", "-c", "loop/x");
  /** Merges a fix into the loop's branch as the loop does. */
  const fix = (name: string, files: Record<string, string>) => {
    plain("switch", "-q", "-c", "fix-branch");
    commit(files, `Fix ${name}`);
    plain("switch", "-q", "loop/x");
    plain("merge", "-q", "--no-ff", "-m", `Merge the fix\n\nMerged-Fix: ${name}`, "fix-branch");
    plain("branch", "-q", "-D", "fix-branch");
  };
  /** Somebody else's commit on the default branch, made in a clone of their own; the local `main` follows it. */
  const onMain = (changed: Record<string, string>) => {
    const clone = join(root, "somebody");
    const theirs = (...args: string[]) => execFileSync("git", ["-c", "user.name=Somebody", "-c", "user.email=somebody@example.test", "-c", "commit.gpgsign=false", ...args], { cwd: clone, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
    if (existsSync(clone)) theirs("pull", "-q", "--ff-only");
    else execFileSync("git", ["clone", "-q", "-c", "core.autocrlf=false", origin, clone], { stdio: ["pipe", "pipe", "pipe"] });
    write(clone, changed);
    theirs("add", "-A");
    theirs("commit", "-q", "-m", "Somebody's change");
    theirs("push", "-q", "origin", "main");
    plain("fetch", "-q", "origin", "main:main");
  };
  const pulls: (PullRequest & { fork?: boolean; title?: string; comments?: readonly { authorAssociation: string; body: string }[] })[] = [];
  const calls: string[] = [];
  const lines: string[] = [];
  let clock = 0;
  const json = (pull: PullRequest & { fork?: boolean }) => ({
    number: pull.number, url: pull.url, state: pull.state, headRefName: pull.branch, headRefOid: pull.state === "OPEN" && pull.fork !== true ? plain("ls-remote", origin, `refs/heads/${pull.branch}`).split("\t")[0] : pull.headCommit,
    baseRefName: pull.base, body: pull.body, mergeable: pull.mergeable, isCrossRepository: pull.fork === true,
  });
  /** What `ci/change-origin.mjs` asks of every commit the harness pushes. */
  const saysOrigin = (branch: string) =>
    equal(plain("log", "-1", "--format=%(trailers:key=Change-Origin,valueonly)", plain("ls-remote", origin, `refs/heads/${branch}`).split("\t")[0]!), "evolution", branch);
  const gh = (args: readonly string[], input?: string): string => {
    const value = (name: string) => args[args.indexOf(name) + 1]!;
    calls.push(args.slice(0, 2).join(" "));
    if (args[0] === "repo") equal(args[2], origin);
    if (args[0] === "repo") return JSON.stringify({ nameWithOwner: "o/r", defaultBranchRef: { name: "main" } });
    if (args[0] === "api" && args[1]!.endsWith("/logs")) return options.log ?? "";
    if (args[0] === "api") {
      const state = (options.gate ?? (() => "passed"))(/commits\/([0-9a-f]+)\//.exec(args[1]!)![1]!);
      const run = { id: 1, name: "gate", app: { slug: "github-actions" }, status: state === "pending" ? "in_progress" : "completed", conclusion: state === "pending" ? null : state === "passed" ? "success" : "failure" };
      return JSON.stringify({ check_runs: [run, ...(state === "failed" ? [{ ...run, id: 2, name: "dotnet" }] : [])] });
    }
    equal(value("--repo"), "o/r");
    if (args[1] === "list") return JSON.stringify([...pulls].reverse().map(json));
    if (args[1] === "create") {
      saysOrigin(value("--head"));
      const number = pulls.length + 1;
      pulls.push({ number, url: `https://example.test/o/r/pull/${number}`, state: "OPEN", branch: value("--head"), base: value("--base"), headCommit: "", body: input!, mergeable: "MERGEABLE", title: value("--title") });
      return `https://example.test/o/r/pull/${number}\n`;
    }
    const index = pulls.findIndex((pull) => String(pull.number) === args[2] || pull.url === args[2]);
    const pull = pulls[index]!;
    if (args[1] === "view" && value("--json") === "reviews,comments") return JSON.stringify({ reviews: [], comments: (pull.comments ?? []).map((comment) => ({ id: comment.body, ...comment })) });
    if (args[1] === "view") return JSON.stringify(json(pull));
    if (args[1] === "edit") {
      saysOrigin(pull.branch);
      pulls[index] = { ...pull, title: value("--title"), body: input! };
      return "";
    }
    equal(args[1], "merge");
    const head = value("--match-head-commit");
    equal(plain("ls-remote", origin, `refs/heads/${pull.branch}`).split("\t")[0], head);
    plain("fetch", "-q", "origin", "main");
    const merged = plain("commit-tree", plain("merge-tree", "--write-tree", "origin/main", head), "-p", "origin/main", "-p", head, "-m", "Merge");
    plain("push", "-q", "origin", `${merged}:refs/heads/main`);
    pulls[index] = { ...pull, state: "MERGED", headCommit: head };
    return "";
  };
  const git = processBranchGit(folder);
  /** A wait that only moves the clock. */
  const pass = async (milliseconds: number) => void (clock += milliseconds);
  const now = () => new Date(clock);
  const onDefault = (path: string) => {
    plain("fetch", "-q", "origin", "main");
    return plain("show", `origin/main:${path}`);
  };
  return { folder, plain, git, commit, fix, onMain, pulls, calls, lines, gh, pass, now, onDefault };
}
