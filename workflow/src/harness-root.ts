import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The folder the harness itself lies in: its program, tools, contracts, settings and specs. What
 * the harness works on, and the output of its runs, lie in the project's folder, `repositoryRoot`.
 * Today both are one folder. A reader of the harness's own files starts from this one.
 */
export const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
