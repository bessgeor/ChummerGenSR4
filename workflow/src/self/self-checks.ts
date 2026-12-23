import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { claudeApiKeyVariable } from "../agents/claude-api-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import type { Worktrees } from "../git/worktrees.js";
import { killTree } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";

export type Ran = { readonly passed: boolean; readonly output: string };

/** Runs Node in a folder. A run that takes too long has not passed. */
export type RunNode = (folder: string, args: readonly string[]) => Promise<Ran>;

const timeoutMilliseconds = 10 * 60_000;
const keptCharacters = 12_000;
/** What code the loop wrote itself does not get. */
const secrets = [claudeApiKeyVariable, "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY", "GH_TOKEN", "GITHUB_TOKEN"];

export function processNode(signal?: AbortSignal): RunNode {
  return (folder, args) =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [...args], {
        cwd: folder, env: childEnvironment(process.env, secrets), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      const add = (text: string) => {
        output = (output + text).slice(-keptCharacters);
      };
      child.stdout.setEncoding("utf8").on("data", add);
      child.stderr.setEncoding("utf8").on("data", add);
      const timer = setTimeout(() => {
        add(`\nStopped after ${timeoutMilliseconds / 60_000} minutes.`);
        killTree(child);
      }, timeoutMilliseconds);
      const stop = () => killTree(child);
      signal?.addEventListener("abort", stop, { once: true });
      if (signal?.aborted === true) stop();
      const ended = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
      };
      child.on("error", (error) => {
        ended();
        reject(new SetupError(`Node could not be started: ${error.message}`));
      });
      child.on("close", (status) => {
        ended();
        if (signal?.aborted === true) reject(new SetupError("Interrupted while a repair was tested."));
        else resolve({ passed: status === 0, output });
      });
    });
}

export type CheckRequest = {
  readonly worktrees: Worktrees;
  /** The folder whose node_modules the checks use, which holds the packages of the running loop. */
  readonly repositoryRoot: string;
  /** Where the two source trees are made. */
  readonly folder: string;
  readonly base: string;
  readonly tip: string;
  readonly tests: readonly string[];
  readonly node: RunNode;
};

const typecheck = ["node_modules/typescript/bin/tsc", "-p", "workflow"];
const runTests = (tests: readonly string[]) => ["--import", "tsx", "--test", ...tests];

/** A source tree with the installed packages, removed afterwards. */
async function inTree<T>(request: CheckRequest, name: string, commit: string, use: (folder: string) => Promise<T>): Promise<T> {
  const folder = join(request.folder, name);
  mkdirSync(request.folder, { recursive: true });
  request.worktrees.addDetached(folder, commit);
  const packages = join(folder, "node_modules");
  let linked = false;
  try {
    symlinkSync(join(request.repositoryRoot, "node_modules"), packages, "junction");
    linked = true;
    return await use(folder);
  } finally {
    // The link goes first: removing the tree through it would empty the installed packages. A link that stays keeps the tree.
    if (linked) {
      if (process.platform === "win32") rmdirSync(packages);
      else unlinkSync(packages);
    }
    request.worktrees.remove(folder);
  }
}

/**
 * Whether the repair's tests show the failure and its end: on the source as it was they compile and fail, and with the
 * repair everything compiles and they pass. Null, or what did not hold. The whole test suite is CI's work.
 */
export async function checkRepair(request: CheckRequest): Promise<string | null> {
  const { node, tests } = request;
  const after = await inTree(request, "after", request.tip, async (folder) => {
    const types = await node(folder, typecheck);
    if (!types.passed) return `The repaired source does not compile:\n${types.output}`;
    const ran = await node(folder, runTests(tests));
    if (!ran.passed) return `The new tests fail with the repair:\n${ran.output}`;
    const source = join(folder);
    return await inTree(request, "before", request.base, async (before) => {
      for (const path of tests) {
        mkdirSync(dirname(join(before, path)), { recursive: true });
        copyFileSync(join(source, path), join(before, path));
      }
      const old = await node(before, typecheck);
      if (!old.passed) return `The new tests do not compile against the source as it was, so they cannot show the failure there:\n${old.output}`;
      for (const path of tests) {
        if ((await node(before, runTests([path]))).passed) return `${path} passes without the repair, so it does not show the failure.`;
      }
      return null;
    });
  });
  return after;
}
