import { deepStrictEqual, equal, notEqual, ok, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createSourceSnapshot, processGit } from "../src/diagnosis/source-snapshot.js";
import { processBranchGit } from "../src/git/branch-git.js";
import { threadBranches, threadSource } from "../src/git/thread-source.js";
import { Worktrees } from "../src/git/worktrees.js";
import { SetupError } from "../src/host/setup-error.js";
import { AcceptedBranch, promote, type Promotion, goalMessage } from "../src/widening/accepted-branch.js";
import { repository, scratch, write } from "./diagnosis-fixtures.js";

const git = (root: string, ...args: string[]) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();

/** What a promotion must leave alone: the checked-out commit, the index and the working tree's status. */
function untouched(root: string) {
  return { head: git(root, "rev-parse", "HEAD"), index: git(root, "write-tree"), status: git(root, "status", "--porcelain=v1", "--untracked-files=all") };
}

/** A promotion that is expected to make a commit. */
function committed(promotion: Promotion): string {
  const commit = promote(promotion);
  if (commit === null) throw new Error("The promotion had nothing to commit.");
  return commit;
}

/** The fixture repository (with uncommitted edits unless `clean`), its snapshot, the thread's source commit and its worktrees. */
async function thread(threadId: string, clean = false) {
  const repo = repository();
  if (clean) {
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "everything");
  }
  const snapshot = await createSourceSnapshot(repo, join(scratch(), "source"), processGit(repo));
  const branchGit = processBranchGit(repo);
  const worktrees = new Worktrees(branchGit, repo);
  const before = untouched(repo);
  const source = threadSource(branchGit, threadId, snapshot.commit, snapshot.folder, join(scratch(), "source.index"));
  const branch = new AcceptedBranch(branchGit, threadId);
  /** A widened worktree at `start` on the cluster's widening branch, with `edits` written into it. */
  const widened = (clusterId: string, start: string, edits: Readonly<Record<string, string>> = {}) => {
    const folder = join(scratch(), "source");
    worktrees.add(folder, threadBranches.widening(threadId, clusterId, 1), start);
    for (const [path, text] of Object.entries(edits)) write(folder, path, text);
    return folder;
  };
  const promotion = (clusterId: string, worktree: string, accepted: string | null, start = accepted ?? source): Promotion => ({
    branch, worktrees, accepted, start, worktree, trailers: { thread: threadId, cluster: clusterId, record: `${threadId}/${clusterId}/repair/1` }, summary: `Fixed ${clusterId}.`,
  });
  return { repo, snapshot, branchGit, worktrees, before, source, branch, widened, promotion };
}

test("the thread's source commit holds the snapshot's uncommitted edits on the snapshot's commit, without touching the repository", async () => {
  const run = await thread("wf-1");
  deepStrictEqual(untouched(run.repo), run.before);
  equal(git(run.repo, "rev-parse", "workflow/wf-1/source"), run.source);
  equal(git(run.repo, "rev-parse", `${run.source}~1`), run.snapshot.commit);
  equal(git(run.repo, "log", "-1", "--format=%s", run.source), "Source captured by thread wf-1");
  // The edit, the untracked file and the deletion are in it; the ignored file is not.
  equal(git(run.repo, "show", `${run.source}:Chummer/frmCreate.cs`), "class frmCreate { int moved; }");
  equal(git(run.repo, "ls-tree", "-r", "--name-only", run.source),
    [".gitignore", "Chummer/frmCreate.cs", "Chummer/untracked.cs", "Core/XmlManager.cs", "README.md", "bin/ChummerGenSR4.exe", "bin/data/skills.xml", "bin/lang/en-us.xml"].join("\n"));
  // Asked again with the same snapshot, the existing branch is the source.
  equal(threadSource(run.branchGit, "wf-1", run.snapshot.commit, run.snapshot.folder, join(scratch(), "source.index")), run.source);
});

test("an existing source branch whose content is not the snapshot's is a setup error, also a sibling commit with the same parent and message", async () => {
  const run = await thread("wf-11");
  const sibling = (content: string) => {
    const index = join(scratch(), "sibling.index");
    const env = { ...process.env, GIT_INDEX_FILE: index };
    execFileSync("git", ["-C", run.repo, "read-tree", run.source], { env });
    const blob = execFileSync("git", ["-C", run.repo, "hash-object", "-w", "--stdin"], { input: content, encoding: "utf8" }).trim();
    execFileSync("git", ["-C", run.repo, "update-index", "--cacheinfo", `100644,${blob},Chummer/frmCreate.cs`], { env });
    const tree = execFileSync("git", ["-C", run.repo, "write-tree"], { env, encoding: "utf8" }).trim();
    return execFileSync("git", ["-C", run.repo, "commit-tree", tree, "-p", run.snapshot.commit, "-m", "Source captured by thread wf-11\n\nThe compiled source as the thread's candidate was built from it.\n"], { encoding: "utf8" }).trim();
  };
  git(run.repo, "update-ref", "refs/heads/workflow/wf-11/source", sibling("class frmCreate { int other; }"));
  throws(() => threadSource(run.branchGit, "wf-11", run.snapshot.commit, run.snapshot.folder, join(scratch(), "source.index")),
    (error) => error instanceof SetupError && /does not hold the sealed snapshot: Chummer\/frmCreate\.cs differs/.test(error.message));
  // A snapshot without Core/ is refused before an existing branch is looked at.
  const bare = await thread("wf-13");
  rmSync(join(bare.snapshot.folder, "Core"), { recursive: true });
  throws(() => threadSource(bare.branchGit, "wf-13", bare.snapshot.commit, bare.snapshot.folder, join(scratch(), "source.index")),
    (error) => error instanceof SetupError && /has no Core\/, which the candidate is compiled from/.test(error.message));
  // The snapshot itself changing is the same mismatch.
  const other = await thread("wf-12");
  write(other.snapshot.folder, "Chummer/frmCreate.cs", "class frmCreate { int later; }");
  throws(() => threadSource(other.branchGit, "wf-12", other.snapshot.commit, other.snapshot.folder, join(scratch(), "source.index")), SetupError);
});

test("line-ending settings and attributes of the machine and the repository do not change the bytes of the source commit or of a worktree", async () => {
  const repo = repository();
  git(repo, "config", "core.autocrlf", "true");
  write(repo, ".gitattributes", "* text eol=crlf\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "everything");
  // An edit with LF endings only, as the candidate is built from it.
  write(repo, "Chummer/frmCreate.cs", "class frmCreate\n{\n    int lf;\n}\n");
  const snapshot = await createSourceSnapshot(repo, join(scratch(), "source"), processGit(repo));
  const branchGit = processBranchGit(repo);
  const source = threadSource(branchGit, "wf-14", snapshot.commit, snapshot.folder, join(scratch(), "source.index"));
  const bytes = readFileSync(join(snapshot.folder, "Chummer", "frmCreate.cs"));
  ok(!bytes.includes("\r"));
  const worktree = join(scratch(), "source");
  new Worktrees(branchGit, repo).add(worktree, threadBranches.widening("wf-14", "d-1", 1), source);
  ok(readFileSync(join(worktree, "Chummer", "frmCreate.cs")).equals(bytes));
});

test("attributes in the repository's info/attributes that convert bytes are a setup error, also for files added later, and ones that convert nothing are no obstacle", async () => {
  const repo = repository();
  const attributes = join(repo, ".git", "info", "attributes");
  mkdirSync(dirname(attributes), { recursive: true });
  const snapshot = await createSourceSnapshot(repo, join(scratch(), "source"), processGit(repo));
  const branchGit = processBranchGit(repo);
  const source = () => threadSource(branchGit, "wf-16", snapshot.commit, snapshot.folder, join(scratch(), "source.index"));
  for (const converting of ["*.cs text eol=crlf\n", "Chummer/NewFeature.cs text eol=crlf\n", "*.cs crlf\n", "*.cs filter=lfs\n", "\"Chummer/New Feature.cs\" ident\n", "[attr]mine text\n", "*.cs diff=csharp working-tree-encoding=utf-16\n"]) {
    writeFileSync(attributes, converting);
    throws(() => source(), (error) => error instanceof SetupError && /info\/attributes sets attributes that convert bytes/.test(error.message), converting);
    equal(git(repo, "for-each-ref", "refs/heads/workflow/wf-16"), "");
  }
  // Attributes that unset, reset or do not convert stay harmless.
  writeFileSync(attributes, "# comment\n\n*.cs diff=csharp -filter -ident -working-tree-encoding -text -eol\n*.md !text !eol binary\n*.png -crlf\n");
  ok(source().length > 0);
});
test("a snapshot equal to its commit is the source commit itself, and a snapshot without Core/ is a setup error", async () => {
  const run = await thread("wf-2", true);
  equal(run.source, run.snapshot.commit);
  equal(git(run.repo, "rev-parse", "workflow/wf-2/source"), run.snapshot.commit);
  rmSync(join(run.snapshot.folder, "Core"), { recursive: true });
  throws(() => threadSource(run.branchGit, "wf-3", run.snapshot.commit, run.snapshot.folder, join(scratch(), "source.index")),
    (error) => error instanceof SetupError && /has no Core\/, which the candidate is compiled from/.test(error.message));
  equal(git(run.repo, "for-each-ref", "refs/heads/workflow/wf-3"), "");
});

test("a snapshot folder whose files were all deleted is deleted in the source commit too", async () => {
  const repo = repository();
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "everything");
  rmSync(join(repo, "bin", "data"), { recursive: true });
  const snapshot = await createSourceSnapshot(repo, join(scratch(), "source"), processGit(repo));
  ok(!existsSync(join(snapshot.folder, "bin", "data")));
  const branchGit = processBranchGit(repo);
  const source = threadSource(branchGit, "wf-10", snapshot.commit, snapshot.folder, join(scratch(), "source.index"));
  notEqual(source, snapshot.commit);
  equal(git(repo, "diff", "--name-status", snapshot.commit, source), "D\tbin/data/skills.xml");
  equal(git(repo, "ls-tree", "-r", "--name-only", source, "--", "bin/data"), "");
});

test("a file git tracks although an ignore rule matches it is in the snapshot and so in the source commit", async () => {
  const repo = repository();
  const exclude = join(repo, ".git", "info", "exclude");
  mkdirSync(dirname(exclude), { recursive: true });
  writeFileSync(exclude, "Chummer/Generated.cs\n");
  write(repo, "Chummer/Generated.cs", "class Generated {}");
  git(repo, "add", "--force", "Chummer/Generated.cs");
  const snapshot = await createSourceSnapshot(repo, join(scratch(), "source"), processGit(repo));
  ok(existsSync(join(snapshot.folder, "Chummer", "Generated.cs")));
  const branchGit = processBranchGit(repo);
  const source = threadSource(branchGit, "wf-17", snapshot.commit, snapshot.folder, join(scratch(), "source.index"));
  equal(git(repo, "show", `${source}:Chummer/Generated.cs`), "class Generated {}");
  // A resumed thread finds the same commit, which holds the snapshot's content.
  equal(threadSource(branchGit, "wf-17", snapshot.commit, snapshot.folder, join(scratch(), "source.index")), source);
});

test("the first promotion commits the widened worktree on the source commit and moves the accepted branch, leaving the repository alone", async () => {
  const run = await thread("wf-4");
  const worktree = run.widened("d-1", run.source, { "Chummer/frmCreate.cs": "class frmCreate { int restored; }" });
  const fix = committed(run.promotion("d-1", worktree, null));
  deepStrictEqual(untouched(run.repo), run.before);
  equal(run.branch.tip(), fix);
  equal(git(run.repo, "rev-parse", threadBranches.widening("wf-4", "d-1", 1)), fix);
  equal(git(run.repo, "log", "--format=%s", "accepted/wf-4"), "Fix discrepancy d-1\nSource captured by thread wf-4\ninitial");
  equal(git(run.repo, "diff", "--name-only", run.source, fix), "Chummer/frmCreate.cs");
  equal(run.branch.repairRecord(fix), "wf-4/d-1/repair/1");
  ok(git(run.repo, "log", "-1", "--format=%B", fix).includes("Fixed d-1.\n\nWorkflow-Thread: wf-4\nDiscrepancy: d-1\nRepair-Record: wf-4/d-1/repair/1\nChange-Origin: evolution"));

  // Resumed after the branch moved: the same commit, nothing new.
  equal(promote(run.promotion("d-1", worktree, null)), fix);
  equal(git(run.repo, "rev-list", "--count", "accepted/wf-4"), "3");

  // A second promotion stacks on the first, in a worktree started at the accepted commit.
  const second = run.widened("d-2", fix, { "Core/XmlManager.cs": "class XmlManager { int restored; }" });
  const next = committed(run.promotion("d-2", second, fix));
  equal(git(run.repo, "rev-parse", `${next}~1`), fix);
  equal(git(run.repo, "diff", "--name-only", fix, next), "Core/XmlManager.cs");
  deepStrictEqual(untouched(run.repo), run.before);

  // A branch moved by something else is a setup error, and nothing is committed.
  git(run.repo, "update-ref", run.branch.ref, run.source);
  const third = run.widened("d-3", next, { "Chummer/untracked.cs": "fixed" });
  throws(() => promote(run.promotion("d-3", third, next)), (error) => error instanceof SetupError && /something else moved it/.test(error.message));
  equal(run.branch.tip(), run.source);
  equal(run.worktrees.head(third), next);
});

test("a promotion killed after its commit and before the branch moved takes the worktree's commit", async () => {
  const run = await thread("wf-5");
  const worktree = run.widened("d-1", run.source, { "Chummer/frmCreate.cs": "class frmCreate { int restored; }" });
  run.worktrees.stage(worktree);
  const made = run.worktrees.commitStaged(worktree, `Fix discrepancy d-1\n\nWorkflow-Thread: wf-5\nDiscrepancy: d-1\nRepair-Record: wf-5/d-1/repair/1\n`);
  equal(run.branch.tip(), null);
  equal(promote(run.promotion("d-1", worktree, null)), made);
  equal(run.branch.tip(), made);
  equal(git(run.repo, "rev-list", "--count", "accepted/wf-5"), "3");
});

test("a widened worktree that stages the accepted tree has nothing to commit", async () => {
  const run = await thread("wf-6");
  // The file written again with the content it had: the worktree stages the tree it started at.
  const worktree = run.widened("d-1", run.source, { "Chummer/frmCreate.cs": "class frmCreate { int moved; }" });
  equal(promote(run.promotion("d-1", worktree, null)), null);
  equal(run.branch.tip(), null);
  equal(run.worktrees.head(worktree), run.source);
});

test("a widened worktree whose branch has a commit that is not the promotion's is a setup error and moves nothing", async () => {
  const run = await thread("wf-15");
  const worktree = run.widened("d-1", run.source, { "Chummer/untracked.cs": "stray" });
  run.worktrees.stage(worktree);
  const stray = run.worktrees.commitStaged(worktree, "Something else\n");
  write(worktree, "Chummer/frmCreate.cs", "class frmCreate { int restored; }");
  run.worktrees.stage(worktree);
  throws(() => promote(run.promotion("d-1", worktree, null)), (error) => error instanceof SetupError && /not at its start/.test(error.message));
  equal(run.branch.tip(), null);
  equal(run.worktrees.head(worktree), stray);
  // The promotion's own commit with another parent than the start is refused the same way.
  const made = run.worktrees.commitStaged(worktree, `Fix discrepancy d-1\n\nRepair-Record: wf-15/d-1/repair/1\n`);
  throws(() => promote(run.promotion("d-1", worktree, null)), (error) => error instanceof SetupError && /not at its start/.test(error.message));
  equal(run.branch.tip(), null);
  notEqual(run.worktrees.parent(made), run.source);
});

test("a widened worktree without Core/ is a setup error and makes no commit", async () => {
  const run = await thread("wf-7");
  const worktree = run.widened("d-1", run.source, { "Chummer/frmCreate.cs": "class frmCreate { int restored; }" });
  rmSync(join(worktree, "Core"), { recursive: true });
  throws(() => promote(run.promotion("d-1", worktree, null)), (error) => error instanceof SetupError && /has no Core\/, which the candidate is compiled from/.test(error.message));
  equal(run.branch.tip(), null);
  equal(run.worktrees.head(worktree), run.source);
});

test("a fix change beside an unchanged Chummer/ makes no commit, and goes into the fix commit beside a change", async () => {
  const run = await thread("wf-8");
  const worktree = run.widened("d-1", run.source, { "fixes/openspec/changes/archive/2026-10-02-fix-d-1/fix.json": "{}" });
  equal(promote(run.promotion("d-1", worktree, null)), null);
  equal(run.branch.tip(), null);
  write(worktree, "Chummer/frmCreate.cs", "class frmCreate { int restored; }");
  const fix = committed(run.promotion("d-1", worktree, null));
  deepStrictEqual(git(run.repo, "diff", "--name-only", run.source, fix).split("\n").sort(), ["Chummer/frmCreate.cs", "fixes/openspec/changes/archive/2026-10-02-fix-d-1/fix.json"]);
});

/** Makes an attempt commit on the thread's source from `edits`, null deleting the file. */
function attempts(run: Awaited<ReturnType<typeof thread>>, threadId: string) {
  return (name: string, edits: Readonly<Record<string, string | null>>, start = run.source) => {
    const folder = join(scratch(), "source");
    run.worktrees.add(folder, threadBranches.attempt(threadId, name, 1), start);
    for (const [path, text] of Object.entries(edits)) {
      if (text === null) rmSync(join(folder, path));
      else write(folder, path, text);
    }
    const commit = run.worktrees.commitAll(folder, `Repair attempt 1 of discrepancy ${name}\n`)!;
    run.worktrees.remove(folder);
    return commit;
  };
}

test("an attempt commit is merged onto the accepted commit unless both changed the same place", async () => {
  const run = await thread("wf-9");
  const made = attempts(run, "wf-9");
  const lines = (changes: Readonly<Record<number, string>> = {}) => Array.from({ length: 20 }, (_, index) => `${changes[index] ?? `line ${index}`}\r\n`).join("");
  // Both sides start from a commit with a file of twenty lines, with the line ends of the original source.
  const base = made("d-0", { "Chummer/Long.cs": lines() });
  const patch = made("d-2", { "Chummer/Long.cs": lines({ 2: "patched" }), "Chummer/added.cs": "added", "Chummer/untracked.cs": null }, base);
  const onto = (name: string, edits: Readonly<Record<string, string | null>>) => run.worktrees.mergedOnto(made(name, edits, base), patch);
  const far = onto("d-3", { "Chummer/Long.cs": lines({ 15: "promoted" }) });
  ok("tree" in far);
  const text = (path: string) => run.worktrees.read(run.worktrees.blob(far.tree, path)!).toString("utf8");
  equal(text("Chummer/Long.cs"), lines({ 2: "patched", 15: "promoted" }));
  equal(text("Chummer/added.cs"), "added");
  equal(run.worktrees.blob(far.tree, "Chummer/untracked.cs"), null);
  // The same line changed otherwise, a file added on both sides, and a file one side deleted and the other changed.
  deepStrictEqual(onto("d-4", { "Chummer/Long.cs": lines({ 2: "promoted" }), "Chummer/added.cs": "other", "Chummer/untracked.cs": "kept" }),
    { conflicts: ["Chummer/Long.cs", "Chummer/added.cs", "Chummer/untracked.cs"] });
  // The same change on both sides leaves the accepted tree.
  const same = made("d-5", { "Chummer/Long.cs": lines({ 2: "patched" }), "Chummer/added.cs": "added", "Chummer/untracked.cs": null }, base);
  deepStrictEqual(run.worktrees.mergedOnto(same, patch), { tree: run.worktrees.tree(same) });
  // The merged tree goes into a worktree byte for byte, with nothing committed.
  const worktree = run.widened("d-2", base);
  run.worktrees.take(worktree, far.tree);
  equal(readFileSync(join(worktree, "Chummer", "Long.cs"), "utf8"), lines({ 2: "patched", 15: "promoted" }));
  equal(existsSync(join(worktree, "Chummer", "untracked.cs")), false);
  equal(run.worktrees.head(worktree), base);
});

test("an attempt that adds a file where the accepted commit has a folder, or a file inside where it has a file, does not apply", async () => {
  const run = await thread("wf-10");
  const made = attempts(run, "wf-10");
  const asFile = made("d-2", { "Chummer/New.cs": "file" });
  const asFolder = made("d-3", { "Chummer/New.cs/Nested.cs": "nested" });
  ok("tree" in run.worktrees.mergedOnto(run.source, asFile));
  deepStrictEqual(run.worktrees.mergedOnto(asFile, asFolder), { conflicts: ["Chummer/New.cs"] });
  deepStrictEqual(run.worktrees.mergedOnto(asFolder, asFile), { conflicts: ["Chummer/New.cs"] });
  // A folder split in two leaves git without a place for a new file in it, and without a file to name.
  const text = (name: string) => `${name}\n`.repeat(20);
  const names = ["a", "b", "c", "d"];
  const base = made("d-4", Object.fromEntries(names.map((name) => [`Chummer/D/${name}.cs`, text(name)])));
  const split = made("d-5", Object.fromEntries(names.flatMap((name, index) => [[`Chummer/D/${name}.cs`, null], [`Chummer/${index < 2 ? "E" : "F"}/${name}.cs`, text(name)]])), base);
  deepStrictEqual(run.worktrees.mergedOnto(split, made("d-6", { "Chummer/D/new.cs": "new" }, base)), { conflicts: [] });
});

test("the commit of a step toward a goal says that the harness decided it", () => {
  const message = goalMessage({ thread: "wf-1", cluster: "s-1", record: "wf-1/s-1/repair/1" }, "Moved it.", { name: "g", title: "Move it" });
  ok(message.endsWith("\n\nWorkflow-Thread: wf-1\nGoal: g\nGoal-Step: s-1\nRepair-Record: wf-1/s-1/repair/1\nChange-Origin: evolution\n"), message);
});
