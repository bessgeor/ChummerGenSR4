import { spawn } from "node:child_process";
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, writeFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";
import { keylessEnvironment } from "../agents/child-environment.js";
import { resolveExecutable } from "../agents/executable.js";
import { killTree } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";
import type { ProgramBlock } from "./block-lists.js";
import {
  BlockAnswerSchema, BlockRequestSchema, type BlockAnswer, type BlockRequest,
} from "./envelope.js";

export type BlockWork = Omit<BlockRequest, "schemaVersion" | "block" | "folders"> & {
  readonly folders: Omit<BlockRequest["folders"], "proof">;
};

export type RunBlockOptions = {
  readonly signal?: AbortSignal;
  readonly environment?: NodeJS.ProcessEnv;
};

/** The last lines a block printed, for the message on its failure. */
const said = (log: string) => readFileSync(log, "utf8").trim().slice(-2000);

function programOf({ command, folder }: ProgramBlock, environment: NodeJS.ProcessEnv): string {
  const named = command[0]!;
  if (named === "node") return process.execPath;
  if (named.includes("/")) return resolve(folder, named);
  const found = resolveExecutable(named, environment);
  if ("problem" in found) throw new SetupError(found.problem);
  return found.path;
}

/** Ends with the program's status, or null when it was stopped at its time limit. */
function start(
  block: ProgramBlock,
  files: readonly string[],
  log: string,
  options: RunBlockOptions,
): Promise<number | null> {
  const stopped = `The block '${block.name}' was stopped because the run was stopped.`;
  if (options.signal?.aborted) return Promise.reject(new SetupError(stopped));
  const environment = keylessEnvironment(options.environment ?? process.env);
  const program = programOf(block, environment);
  const output = openSync(log, "w");
  return new Promise<number | null>((done, reject) => {
    // Its output goes to a file: a process it leaves behind could hold a pipe open for ever.
    const child = spawn(program, [...block.command.slice(1), ...files], {
      cwd: block.folder,
      env: environment,
      stdio: ["ignore", output, output],
      windowsHide: true,
    });
    let isLate = false;
    const timer = setTimeout(() => {
      isLate = true;
      killTree(child);
    }, block.minutes * 60_000);
    const stop = () => killTree(child);
    options.signal?.addEventListener("abort", stop, { once: true });
    const ended = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", stop);
    };
    child.on("error", (error) => {
      ended();
      reject(new SetupError(`The block '${block.name}' cannot start ${program}: ${error.message}`));
    });
    child.on("exit", (status, signal) => {
      ended();
      if (options.signal?.aborted) reject(new SetupError(stopped));
      else if (isLate) done(null);
      else if (status === null)
        reject(new SetupError(`The block '${block.name}' ended from ${signal}.`));
      else done(status);
    });
  }).finally(() => closeSync(output));
}

function requireProof(block: ProgramBlock, answer: BlockAnswer, proof: string): void {
  const root = realpathSync(proof) + sep;
  for (const file of answer.proof) {
    const path = join(proof, file);
    if (!existsSync(path) || !statSync(path).isFile() || !realpathSync(path).startsWith(root))
      throw new SetupError(`The block '${block.name}' names the proof ${file}, not in ${proof}.`);
  }
}

/**
 * Starts a block as a program of its own and returns its answer. `folder` must not exist yet; it
 * keeps the request, the answer, what the block printed (`output.log`) and its `proof/`. The block
 * gets the paths of the request and of the answer it has to write as its last two arguments, and
 * ends with status 0 once it has answered, also when the answer is `failed`. Anything else, such
 * as another status, no answer or one that breaks the contract, is a setup error: a block that
 * broke has judged nothing.
 */
export async function runBlock(
  block: ProgramBlock,
  work: BlockWork,
  folder: string,
  options: RunBlockOptions = {},
): Promise<BlockAnswer> {
  if (!block.places.includes(work.place))
    throw new SetupError(`The block '${block.name}' is not one for ${work.place}.`);
  if (existsSync(folder)) throw new SetupError(`${folder} holds an earlier run of a block.`);
  const proof = join(folder, "proof");
  const request = BlockRequestSchema.parse({
    ...work, schemaVersion: 1, block: block.name, folders: { ...work.folders, proof },
  });
  mkdirSync(proof, { recursive: true });
  const requestFile = join(folder, "request.json");
  const answerFile = join(folder, "answer.json");
  const log = join(folder, "output.log");
  writeFileSync(requestFile, `${JSON.stringify(request, null, 2)}\n`);

  const status = await start(block, [requestFile, answerFile], log, options);
  if (status === null)
    throw new SetupError(
      `The block '${block.name}' was stopped after ${block.minutes} minutes: ${said(log)}`,
    );
  if (status !== 0)
    throw new SetupError(`The block '${block.name}' ended with status ${status}: ${said(log)}`);
  if (!existsSync(answerFile))
    throw new SetupError(`The block '${block.name}' wrote no answer: ${said(log)}`);
  const answer = readDocument(answerFile, BlockAnswerSchema);
  requireProof(block, answer, proof);
  return answer;
}
