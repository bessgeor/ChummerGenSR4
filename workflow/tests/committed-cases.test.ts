import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { composeSuite } from "../src/cases/suite.js";
import { fixtureCaseFile } from "../src/cases/case-plan.js";
import { readAttempts } from "../src/discovery/attempts.js";
import { readRegistry, registryPaths } from "../src/discovery/registry.js";
import { actionsSha256 } from "../src/discovery/scenario-cases.js";
import { privateText, textsOf } from "../src/publication/private-text.js";

// The loop merges the cases it discovers once CI passes, so this is what CI knows of them.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const paths = registryPaths(root);

test("the committed cases belong together, name characters the repository has and can be run as one suite", () => {
  const registry = readRegistry(paths);
  ok(registry !== null);
  for (const entry of registry.entries) {
    equal(entry.case, `${entry.fixtureCase}@${entry.scenario}`);
    equal(entry.actionsSha256, actionsSha256(entry.fixtureCase, entry.actions), entry.case);
    ok(entry.fixture.startsWith("../fixtures/characters/") && existsSync(join(dirname(paths.caseFile), entry.fixture)), entry.case);
  }
  const suite = composeSuite(fixtureCaseFile(root), paths, join(root, "out", "suite-cases.json"));
  ok(suite.characters.length > registry.entries.length);
});

test("the committed cases and attempts hold no path of a machine, address, link or key", () => {
  deepStrictEqual(textsOf([readRegistry(paths), readAttempts(paths.attempts)]).filter((text) => privateText(text) !== null), []);
});
