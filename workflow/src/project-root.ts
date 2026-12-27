import { realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { harnessRoot } from "./harness-root.js";
import { SetupError } from "./host/setup-error.js";
import { readAtStart } from "./host/setup-exit.js";

/** Names the folder of the project when it is not the harness's own. */
export const projectVariable = "HARNESS_PROJECT";

/** The folder of the project the harness works on: the harness's own unless the variable names one. */
export function projectRootOf(env: Readonly<Record<string, string | undefined>>): string {
  const named = env[projectVariable];
  if (named === undefined || named === "") return harnessRoot;
  if (!isAbsolute(named))
    throw new SetupError(`${projectVariable} must be a full path, got '${named}'.`);
  if (statSync(named, { throwIfNoEntry: false })?.isDirectory() !== true)
    throw new SetupError(`${projectVariable} names ${named}, which is no folder.`);
  return resolve(named);
}

/** Every command takes it from here; the processes a command starts inherit the variable. */
export const projectRoot = readAtStart(() => projectRootOf(process.env));

/** Whether the harness works on the repository it lies in. */
export function isOwnProject(project: string): boolean {
  return realpathSync.native(project) === realpathSync.native(harnessRoot);
}
