import { existsSync } from "node:fs";
import { join } from "node:path";
import { fixtureCaseFile, planCases } from "../cases/case-plan.js";
import { suiteFileName, writeSuite } from "../cases/suite.js";
import { compiledSourcePaths, processGit } from "../diagnosis/source-snapshot.js";
import { registryPaths } from "../discovery/registry.js";
import type { CoverageGoal } from "../goal/goal-file.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { buildCoverageManifest } from "../inventory/coverage-manifest.js";
import { defaultScopeFile } from "../inventory/inventory-service.js";
import { readScope } from "../inventory/scope.js";
import { buildSourceInventory } from "../inventory/source-inventory.js";
import { readDocument } from "../steps/read-document.js";
import { brokenWays, DeclaredWaysSchema, waysPath, type DeclaredWays } from "./declared-ways.js";
import { screenItems } from "./screen-coverage.js";

/** What a met goal's ways in the repository no longer reach, or null when they reach everything. */
export function brokenWaysOf(repositoryRoot: string, goal: CoverageGoal): string | null {
  const file = waysPath(goal.name);
  const path = join(repositoryRoot, file);
  if (!existsSync(path)) return `The goal ${goal.name} was met, but ${file} is gone.`;
  const ways = readDocument(path, DeclaredWaysSchema);
  if (ways.goal !== goal.name) return `${file} is of the goal ${ways.goal}.`;
  return brokenWaysIn(repositoryRoot, goal, ways);
}

/**
 * What the source and the stored cases of a checkout, as they are now, leave without one of the
 * ways; null when nothing. It reads files only: no build, no window, no model.
 */
export function brokenWaysIn(
  repositoryRoot: string,
  goal: CoverageGoal,
  ways: DeclaredWays,
): string | null {
  const paths = compiledSourcePaths(repositoryRoot, processGit(repositoryRoot));
  const inventory = buildSourceInventory(repositoryRoot, paths);
  const scope = readScope(join(repositoryRoot, defaultScopeFile));
  const manifest = buildCoverageManifest({
    inventory,
    scope,
    scopePath: defaultScopeFile,
    plan: [],
    runs: [],
  });
  const items = screenItems(inventory, manifest, goal.measure);
  const scratch = createScratchFolder("ways-");
  try {
    const caseFile = join(scratch.path, suiteFileName);
    writeSuite(fixtureCaseFile(repositoryRoot), registryPaths(repositoryRoot), caseFile);
    const suite = planCases(caseFile, [], []).cases;
    return brokenWays({ goal, ways, suite, inventory, items });
  } finally {
    scratch.remove();
  }
}
