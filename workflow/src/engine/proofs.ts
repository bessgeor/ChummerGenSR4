import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { gitVariables } from "./git-variables.js";

/** The engine's own records in the project: its tasks' logs change while the code does not. */
export const engineRecords = ".project";

/** `task`: the checks and the review of one task. `whole`: every check, on the combined result. */
export const proofScopes = ["task", "whole"] as const;
export type ProofScope = (typeof proofScopes)[number];

export const ProofSchema = z.strictObject({
  scope: z.enum(proofScopes),
  /** The tree of the checked code, without the engine's records. */
  tree: z.string().regex(/^[0-9a-f]{40,64}$/),
  /** What was checked, such as `task T001`. */
  of: z.string(),
  provenUtc: z.string(),
});
export type Proof = z.infer<typeof ProofSchema>;

type Git = (...args: string[]) => string;

/** Runs `use` with git commands on an index of its own, so that the worktree's stays as it is. */
function withIndex<T>(folder: string, use: (git: Git) => T): T {
  const scratch = mkdtempSync(join(tmpdir(), "harness-tree-"));
  const env = { ...process.env, ...gitVariables, GIT_INDEX_FILE: join(scratch, "index") };
  try {
    return use((...args) =>
      execFileSync("git", args, {
        cwd: folder,
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 1 << 27,
      }).trim(),
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const dropRecords = (git: Git) =>
  git("rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", engineRecords);

/** The tree of a commit's code. `folder` is any worktree of its repository. */
export const codeTree = (folder: string, commit: string): string =>
  withIndex(folder, (git) => {
    git("read-tree", commit);
    dropRecords(git);
    return git("write-tree");
  });

/** The tree that the code in a worktree would have if all of it were committed now. */
export const codeTreeOfFiles = (folder: string): string =>
  withIndex(folder, (git) => {
    git("read-tree", "HEAD");
    git("add", "--all", "--", ":/");
    dropRecords(git);
    return git("write-tree");
  });

/** A commit's code with the engine's records of `start`: only code differs between the two. */
export const codeSince = (folder: string, start: string, commit: string): string =>
  withIndex(folder, (git) => {
    git("read-tree", commit);
    dropRecords(git);
    if (git("ls-tree", "--name-only", start, "--", engineRecords) !== "")
      git("read-tree", `--prefix=${engineRecords}/`, `${start}:${engineRecords}`);
    return git("write-tree");
  });

const proofFile = (folder: string, scope: ProofScope, tree: string) =>
  join(folder, `${tree}-${scope}.json`);

export function keepProof(folder: string, proof: Proof): void {
  mkdirSync(folder, { recursive: true });
  const text = `${JSON.stringify(ProofSchema.parse(proof), null, 2)}\n`;
  writeFileSync(proofFile(folder, proof.scope, proof.tree), text);
}

/** The proof that exactly this code passed the checks of `scope`, or null. */
export function findProof(folder: string, scope: ProofScope, tree: string): Proof | null {
  const file = proofFile(folder, scope, tree);
  if (!existsSync(file)) return null;
  const proof = ProofSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  return proof.scope === scope && proof.tree === tree ? proof : null;
}

const script = fileURLToPath(new URL("./proof-command.ts", import.meta.url));

/** The variable through which a check in the project's own files finds the harness. */
export const proofVariable = "HARNESS_CHECK";

/**
 * The value of the variable: a shell command that asks for a proof in `folder`. Forward slashes, as
 * the shell on Windows takes a backslash for its own.
 */
export const proofProgram = (folder: string): string =>
  [process.execPath, "--import", import.meta.resolve("tsx"), script, folder]
    .map((part) => `"${part.replaceAll("\\", "/")}"`)
    .join(" ");

/**
 * The check that the engine runs before it takes a task in, for the task's file. It runs no build
 * or test: the harness did. The engine wants the check to name a file of the task, as `:` does.
 */
export function taskCheck(files: readonly string[]): string {
  const unsafe = files.find((path) => path.includes("'"));
  if (unsafe !== undefined) throw new Error(`A check cannot name ${unsafe}.`);
  const named = files.map((path) => `'${path}'`).join(" ");
  return `: ${named} && eval "$${proofVariable} task"`;
}

/** The project's check: that all checks passed on exactly the present code. */
export const wholeCheck = `eval "$${proofVariable} whole"`;
