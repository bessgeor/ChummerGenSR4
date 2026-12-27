// Where the two sides lie: in one checkout, or the project where HARNESS_PROJECT says, or nowhere when the harness is alone.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dirname, "..", "..");
export const project = resolve(process.env.HARNESS_PROJECT || root);
/** Why a test of both sides cannot run, or false. */
export const isAlone = existsSync(join(project, "workflow", "adapter.json")) ? false : "the harness is here without a project";
