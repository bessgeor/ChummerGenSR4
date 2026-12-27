import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { adapter } from "../adapter.js";
import { recordCandidateSha256, recordCandidateSource } from "../diagnosis/candidate-source.js";
import { compiledSourceIdentity, processGit } from "../diagnosis/source-snapshot.js";
import type { HostRunner } from "../host/host-runner.js";
import { SetupError } from "../host/setup-error.js";
import type { WorkflowPaths } from "../paths.js";
import { sha256File } from "../steps/fingerprint.js";
import type { CoverageHost } from "./coverage-service.js";

export type InstrumentHost = Pick<CoverageHost, "prepareInstrument" | "instrument">;

/** The methods of the original app and of the library built from the source, listed beside the app. */
export type MethodLists = { readonly original: string; readonly library: string };

/** Where the lists of the app in a folder are. */
export function methodLists(app: string): MethodLists {
  const beside = dirname(app);
  return {
    original: join(beside, "original-methods.json"),
    library: join(beside, "library-methods.json"),
  };
}

const removal = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 } as const;

/**
 * Puts a copy of the original app that notes the methods it runs where a thread's captures take
 * their second app from, so that a thread that only covers never runs a build. The original itself
 * is only read, and every capture compares the copy's picture with the original's own. The library
 * is built to list its methods, and is not run.
 */
export async function placeOriginal(
  paths: WorkflowPaths,
  host: HostRunner,
  tool: InstrumentHost,
  library: string,
  signal?: AbortSignal,
): Promise<void> {
  const stop = signal === undefined ? {} : { signal };
  const app = paths.candidateApp;
  const beside = dirname(app);
  const built = join(beside, "library");
  const lists = methodLists(app);
  // Taken before anything else, as a build does it, so that an edit meanwhile shows.
  const source = await compiledSourceIdentity(
    paths.repositoryRoot,
    processGit(paths.repositoryRoot),
  );
  for (const folder of [app, built]) {
    rmSync(folder, removal);
    mkdirSync(folder, { recursive: true });
  }
  await tool.prepareInstrument(signal);

  const status = await host.run({
    resource: "cpu",
    label: "build library",
    command: "dotnet",
    args: [
      "build",
      join(paths.repositoryRoot, adapter.libraryProject),
      "-c",
      "Release",
      "--nologo",
      "-v",
      "quiet",
      "-o",
      built,
      `-p:BaseIntermediateOutputPath=${join(beside, "library-obj")}/`,
    ],
    ...stop,
  });
  if (status !== 0) throw new SetupError(`The library build failed (exit ${status}).`);
  await tool.instrument({
    label: "list library methods",
    app: built,
    library,
    output: lists.library,
    ...stop,
  });

  const original = join(paths.canonicalApp, adapter.executable);
  if (!existsSync(original)) throw new SetupError(`The original app is missing: ${original}`);
  copyFileSync(original, join(app, adapter.executable));
  await tool.instrument({
    label: "note original methods",
    app,
    library: adapter.executable,
    output: lists.original,
    ...stop,
  });
  recordCandidateSource(paths, source);
  recordCandidateSha256(paths, await sha256File(join(app, adapter.executable)));
}
