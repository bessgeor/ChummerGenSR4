// Checks a proposal of the loop apart from the loop, for CI and for whoever reviews it.
//   node --import tsx workflow/src/self/check-proposal.ts <base commit> <head commit> [ability]
// With `ability`, by the rules for a new ability of the loop, whose branch is `loop-proposal/ability-<id>`.
// Exit status: 0 the files are ones a proposal may touch and its new tests fail without it and pass with it; 1 not so; 2 wrong usage.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { processBranchGit } from "../git/branch-git.js";
import { Worktrees } from "../git/worktrees.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { commitPatch } from "../repair/patch.js";
import { checkRepair, processNode } from "./self-checks.js";
import { guardRepair, isChangedTest, isNewTest, type Reach } from "./self-scope.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const [given, head, kind] = process.argv.slice(2);

async function problems(base: string, tip: string, reach: Reach): Promise<readonly string[]> {
  const worktrees = new Worktrees(processBranchGit(repositoryRoot), repositoryRoot);
  const scratch = createScratchFolder("check-proposal-");
  try {
    const patch = commitPatch(worktrees, base, tip, join(scratch.path, "patch"));
    const broken = guardRepair(patch, [], reach, join(scratch.path, "patch"));
    if (broken.length > 0) return broken;
    const tests = patch.files.filter(isNewTest).map((file) => file.path);
    const existing = patch.files.filter(isChangedTest).map((file) => file.path);
    const problem = await checkRepair({ worktrees, repositoryRoot, folder: join(scratch.path, "trees"), base, tip, tests, existing, isAbility: reach === "ability", node: processNode() });
    return problem === null ? [] : [problem];
  } finally {
    scratch.remove();
  }
}

if (given === undefined || head === undefined || (kind !== undefined && kind !== "ability")) {
  console.error("usage: node --import tsx workflow/src/self/check-proposal.ts <base commit> <head commit> [ability]");
  process.exitCode = 2;
} else {
  const base = processBranchGit(repositoryRoot)(["merge-base", given, head]).trim();
  const found = await problems(base, head, kind ?? "proposal");
  for (const problem of found) console.error(problem);
  if (found.length === 0) console.log("The proposal touches only what it may, and its new tests fail without it and pass with it.");
  process.exitCode = found.length === 0 ? 0 : 1;
}
