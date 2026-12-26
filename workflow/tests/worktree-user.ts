// Works in worktrees of the repository `process.argv[3]` as one of two processes that do so at the same time.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { processBranchGit } from "../src/git/branch-git.js";
import { Worktrees } from "../src/git/worktrees.js";

const [role, repository] = process.argv.slice(2) as [string, string];
const git = processBranchGit(repository);
const worktrees = new Worktrees(git, repository);
for (let round = 1; round <= 12; round++) {
  const folder = join(repository, "..", `${role}-${round}`);
  worktrees.add(folder, `${role}/work`, "HEAD");
  writeFileSync(join(folder, role), String(round));
  const tip = worktrees.commitAll(folder, `${role} ${round}`)!;
  worktrees.remove(folder);
  if (role === "thread") git(["merge", "-q", "--no-ff", "-m", "Merge", tip], { cwd: repository, worktree: repository, userSettings: true });
  else git(["update-ref", "refs/kept", tip]);
}
