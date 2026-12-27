import { join } from "node:path";
import type { WorkflowPaths } from "../paths.js";

/** The command line of the harness's script that builds the project's app, but for the options of one build. */
export function candidateBuildArguments(paths: WorkflowPaths): string[] {
  const script = join(paths.harnessRoot, "parity", "scripts", "build-candidate.mjs");
  return [script, "--project", paths.repositoryRoot];
}
