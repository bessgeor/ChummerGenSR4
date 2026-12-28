import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { billingVariables } from "../agents/claude-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import { resolveExecutable } from "../agents/executable.js";
import { harnessRoot } from "../harness-root.js";
import { killTree } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";
import { fingerprintFolder } from "../steps/fingerprint.js";
import { gitVariables } from "./git-variables.js";
import { proofProgram, proofVariable } from "./proofs.js";

/** The one version of GSD Path the harness runs. Read what changed before moving to another. */
export const gsdPathVersion = "1.7.1";

/** Over the path and content of every file of the published package. */
const publishedFingerprint = "e04c9552a60e19766d38e159055ce28e653a1b542c2ddb583b1027a8959be6e3";

/** The scripts the harness starts. The installer and the update check are left out on purpose. */
const scripts = {
  audit: "gsd-path/scripts/check_docs_audit.py",
  detect: "gsd-path/scripts/detect_project.py",
  dispatch: "gsd-path-build/scripts/dispatch_driver.py",
  git: "gsd-path/scripts/pipeline_git.py",
  handoffs: "gsd-path/scripts/check_handoffs.py",
  isolation: "gsd-path-build/scripts/isolation.py",
  state: "gsd-path/scripts/pipeline_state.py",
  workflow: "gsd-path/scripts/workflow_run.py",
} as const;
export type GsdPathScript = keyof typeof scripts;

/** Starts the build driver, with the one rule replaced that the harness has no need of. */
const sideBySide = fileURLToPath(new URL("./side_by_side.py", import.meta.url));

const secret = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

/** `GSD_PATH_JEV` sends a change to an outside service; Python's variables could replace code. */
const unwanted = /^(?:GSD_PATH_JEV|PYTHON)/i;

export type GsdPathFolders = {
  /** The home folder its scripts see, so that the user's own settings for GSD Path don't count. */
  readonly home: string;
  /** Where it puts the worktrees of the tasks, outside the project's folder. */
  readonly worktrees: string;
  /** Where the harness keeps the proofs that the checks of tasks ask for (`proofs.ts`). */
  readonly proofs: string;
};

export type GsdPathResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

/** The environment of a script: no keys, no outside service, and folders of the harness's own. */
export function gsdPathEnvironment(
  environment: NodeJS.ProcessEnv,
  folders: GsdPathFolders,
  userHome = homedir(),
): Record<string, string> {
  const names = Object.keys(environment);
  const removed = names.filter((name) => secret.test(name) || unwanted.test(name));
  return childEnvironment(
    environment,
    [...removed, ...billingVariables, "HOME", "USERPROFILE", "GSD_PATH_WORKTREE_ROOT"],
    {
      HOME: folders.home,
      USERPROFILE: folders.home,
      GSD_PATH_WORKTREE_ROOT: folders.worktrees,
      [proofVariable]: proofProgram(folders.proofs),
      GIT_CONFIG_GLOBAL: environment["GIT_CONFIG_GLOBAL"] ?? join(userHome, ".gitconfig"),
      ...gitVariables,
      PYTHONUTF8: "1",
    },
  );
}

/** The installed package's folder, once its files are those of the published version. */
export async function checkedPackage(root = harnessRoot): Promise<string> {
  const folder = join(root, "node_modules", "@opengsd", "gsd-path");
  const description = join(folder, "package.json");
  if (!existsSync(description))
    throw new SetupError(`GSD Path is not installed in ${folder}; run npm ci.`);
  const { version } = JSON.parse(readFileSync(description, "utf8")) as { version?: string };
  if (version !== gsdPathVersion)
    throw new SetupError(
      `${folder} holds GSD Path ${version}, not ${gsdPathVersion}; run npm ci.`,
    );
  if ((await fingerprintFolder(folder, true)) !== publishedFingerprint)
    throw new SetupError(
      `The files in ${folder} are not those of GSD Path ${gsdPathVersion}; run npm ci.`,
    );
  return folder;
}

/** Runs scripts of GSD Path. Only `openGsdPath` makes one, after it has checked the package. */
export class GsdPath {
  constructor(
    private readonly folder: string,
    /** The environment of its scripts, which git needs too when it works on the same project. */
    readonly variables: Record<string, string>,
    private readonly python: string,
  ) {}

  /** The folder with the roles and templates of its phases, for the agents that carry them out. */
  get skill(): string {
    return join(this.folder, "skills", "gsd-path");
  }

  /** The script's own status and output; one that can't start or is stopped is a setup error. */
  run(
    script: GsdPathScript,
    args: readonly string[],
    project: string,
    signal?: AbortSignal,
  ): Promise<GsdPathResult> {
    const program = resolveExecutable(this.python, this.variables);
    if ("problem" in program) return Promise.reject(new SetupError(program.problem));
    const path = join(this.folder, "skills", ...scripts[script].split("/"));
    const started = script === "dispatch" ? [sideBySide, path] : [path];
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      // -B: a compiled file beside the scripts would change the package's fingerprint.
      const child = spawn(program.path, ["-B", ...started, ...args], {
        cwd: project,
        env: this.variables,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      const output = { stdout: "", stderr: "" };
      for (const name of ["stdout", "stderr"] as const)
        child[name].setEncoding("utf8").on("data", (text: string) => (output[name] += text));
      const stop = () => killTree(child);
      signal?.addEventListener("abort", stop, { once: true });
      const done = () => signal?.removeEventListener("abort", stop);
      child.on("error", (error) => {
        done();
        reject(new SetupError(`GSD Path cannot start ${program.path}: ${error.message}`));
      });
      child.on("close", (status, ended) => {
        done();
        if (signal?.aborted) reject(new SetupError(`GSD Path's ${script} was stopped.`));
        else if (status === null)
          reject(new SetupError(`GSD Path's ${script} ended from ${ended}.`));
        else resolve({ status, ...output });
      });
    });
  }
}

/** Checks the installed package and prepares its folders. Open it again before each use. */
export async function openGsdPath(
  folders: GsdPathFolders,
  options: { readonly python?: string; readonly environment?: NodeJS.ProcessEnv } = {},
): Promise<GsdPath> {
  const folder = await checkedPackage();
  for (const path of [folders.home, folders.worktrees]) mkdirSync(path, { recursive: true });
  const python = options.python ?? (process.platform === "win32" ? "python" : "python3");
  const environment = gsdPathEnvironment(options.environment ?? process.env, folders);
  return new GsdPath(folder, environment, python);
}
