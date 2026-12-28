import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { claudeApiKeyVariable } from "../agents/claude-api-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import type { Worktrees } from "../git/worktrees.js";
import { killTree } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";
import { projectVariable } from "../project-root.js";

export type Ran = { readonly passed: boolean; readonly output: string };

/**
 * Runs Node, or the .NET tools for a change of the parity tools, in a folder. A run that takes too long has not passed.
 * `project` is the folder of the project when it is not the source tree's own.
 */
export type RunNode = (folder: string, args: readonly string[], program?: "node" | "dotnet", project?: string) => Promise<Ran>;

const timeoutMilliseconds = 10 * 60_000;
const keptCharacters = 12_000;
/** What code the loop wrote itself does not get. */
export const secrets = [claudeApiKeyVariable, "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY", "GH_TOKEN", "GITHUB_TOKEN"];

/** The project of a source tree: the tree itself, or its sample project when it holds the harness alone. */
function projectOf(folder: string): Record<string, string> {
  const sample = join(folder, "workflow", "tests", "sample-project");
  const isAlone = !existsSync(join(folder, "workflow", "adapter.json")) && existsSync(sample);
  return isAlone ? { [projectVariable]: sample } : {};
}

export function processNode(signal?: AbortSignal): RunNode {
  return (folder, args, program = "node", project) =>
    new Promise((resolve, reject) => {
      const child = spawn(program === "node" ? process.execPath : program, [...args], {
        // Unless told otherwise the source tree is its own project, as in CI. A build server that outlives the build would keep files of the source tree open.
        cwd: folder, env: childEnvironment(process.env, [...secrets, projectVariable], { MSBUILDDISABLENODEREUSE: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1", ...(project === undefined ? projectOf(folder) : { [projectVariable]: project }) }), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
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
        reject(new SetupError(`${program} could not be started: ${error.message}`));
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
  /** The tests that were there and that the change adjusts; they only have to pass with it. */
  readonly existing?: readonly string[];
  /** A new ability: a new test may use what only the change brings, so it need not compile without it. */
  readonly isAbility?: boolean;
  readonly node: RunNode;
};

const typecheck = ["node_modules/typescript/bin/tsc", "-p", "workflow"];
const toolTests = "parity/tests/Parity.Tests/Parity.Tests.csproj";
const buildTools = ["build", toolTests, "-c", "Release", "-p:UseSharedCompilation=false"];
/** The parity tools with all their tests, as CI builds them. */
const buildAllTools = ["build", "parity/Parity.slnx", ...buildTools.slice(2)];
const isTool = (test: string) => test.endsWith(".cs");

/** Compiles the program, and the parity tools with their tests when a new test is one of theirs; null or what did not compile. */
async function compile(node: RunNode, folder: string, tests: readonly string[]): Promise<string | null> {
  const types = await node(folder, typecheck);
  if (!types.passed) return types.output;
  if (!tests.some(isTool)) return null;
  const built = await node(folder, buildTools, "dotnet");
  return built.passed ? null : built.output;
}

/** Runs one new test file. A filter that finds no test passes, also without the change, where that is a problem. */
function runTest(node: RunNode, folder: string, test: string): Promise<Ran> {
  if (!isTool(test)) return node(folder, ["--import", "tsx", "--test", test]);
  return node(folder, ["test", toolTests, "-c", "Release", "--no-build", "--filter", `FullyQualifiedName~Parity.Tests.${basename(test, ".cs")}.`], "dotnet");
}

/** A source tree with the installed packages, removed afterwards. */
export async function inTree<T>(request: Pick<CheckRequest, "worktrees" | "repositoryRoot" | "folder">, name: string, commit: string, use: (folder: string) => Promise<T>): Promise<T> {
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
    // The link goes first: removing the tree through it would empty the installed packages. A link that stays keeps the
    // tree, and so does a build that still holds a file of it: what the check found counts, and the folder is used once.
    try {
      if (linked) {
        if (process.platform === "win32") rmdirSync(packages);
        else unlinkSync(packages);
      }
      request.worktrees.remove(folder);
    } catch {
      // Left behind in the repair's own folder.
    }
  }
}

type Compiled = Pick<CheckRequest, "worktrees" | "repositoryRoot" | "folder" | "base" | "tip" | "node">;

/** A setup error when a build fails without the change, too: then the machine is at fault. */
function buildsUnchanged(request: Compiled, build: readonly string[]): Promise<void> {
  return inTree(request, "unchanged", request.base, async (folder) => {
    const built = await request.node(folder, build, "dotnet");
    if (!built.passed) throw new SetupError(`the parity tools do not build here even without the change:\n${built.output.slice(-1000)}`);
  });
}

/**
 * What of a change to `paths` does not compile, or null: the program, and with C# the parity tools with all their tests, those on
 * windows too. It runs nothing of the change, so it needs no review before it.
 */
export async function compileProblem(request: Compiled, paths: readonly string[]): Promise<string | null> {
  const { node } = request;
  return await inTree(request, "compiled", request.tip, async (folder) => {
    const types = await node(folder, typecheck);
    const problems = types.passed ? [] : [`The program does not compile:\n${types.output}`];
    // Both, since a round learns only what it is told.
    if (paths.some(isTool)) {
      const built = await node(folder, buildAllTools, "dotnet");
      if (!built.passed) {
        await buildsUnchanged(request, buildAllTools);
        problems.push(`The parity tools or their tests do not compile:\n${built.output}`);
      }
    }
    return problems.length === 0 ? null : problems.join("\n");
  });
}

/**
 * Whether the repair's tests show the failure and its end: on the source as it was they compile and fail, and with the
 * repair everything compiles and they pass. Null, or what did not hold. The whole test suite is CI's work.
 */
export async function checkRepair(request: CheckRequest): Promise<string | null> {
  const { node, tests } = request;
  const all = [...tests, ...(request.existing ?? [])];
  const after = await inTree(request, "after", request.tip, async (folder) => {
    const problem = await compile(node, folder, all);
    if (problem !== null) {
      if (all.some(isTool)) await buildsUnchanged(request, buildTools);
      return `The repaired source does not compile:\n${problem}`;
    }
    for (const test of all) {
      const ran = await runTest(node, folder, test);
      if (!ran.passed) return `${tests.includes(test) ? "The new tests fail" : `${test} fails`} with the repair:\n${ran.output}`;
    }
    return await inTree(request, "before", request.base, async (before) => {
      for (const path of tests) {
        mkdirSync(dirname(join(before, path)), { recursive: true });
        copyFileSync(join(folder, path), join(before, path));
      }
      const old = await compile(node, before, tests);
      if (old !== null) return request.isAbility === true ? null : `The new tests do not compile against the source as it was, so they cannot show the failure there:\n${old}`;
      for (const path of tests) {
        if ((await runTest(node, before, path)).passed) return `${path} passes without the repair, so it does not show the failure.`;
      }
      return null;
    });
  });
  return after;
}
