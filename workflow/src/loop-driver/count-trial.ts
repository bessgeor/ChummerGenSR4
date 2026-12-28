import { copyFileSync, rmSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { z } from "zod";
import type { TrialCount } from "../self/develop-ability.js";
import type { RunNode } from "../self/self-checks.js";
import { readDocument } from "../steps/read-document.js";
import { withAppSource } from "./app-source.js";

/** Named from this folder, as an import would be, so that CI's planner sees which tests reach it. */
const script = posix.join("workflow/src/loop-driver", "../self/trial-coverage.ts");
const CoveredSchema = z.strictObject({ covered: z.array(z.string()) });

/**
 * Measures the trial of an ability with the changed program in its source tree. The script is this
 * program's own: the tree may be older than it, and no ability may change it.
 */
export function trialCount(project: string, harness: string, node: RunNode): TrialCount {
  return ({ tree, caseFile, caseName, runFolder }) => {
    const folder = dirname(caseFile);
    return withAppSource(project, tree, folder, async (source) => {
      const output = join(folder, "trial-coverage.json");
      rmSync(output, { force: true });
      copyFileSync(join(harness, script), join(tree, script));
      const args = ["--import", "tsx", script, source, runFolder, caseName, output];
      const ran = await node(tree, args, "node", source);
      if (!ran.passed) return { problem: ran.output };
      return readDocument(output, CoveredSchema);
    });
  };
}
