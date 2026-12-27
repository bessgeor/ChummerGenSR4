import { deepStrictEqual, throws } from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SetupError } from "../src/host/setup-error.js";
import { readHarnessSettings, retroNumbers } from "../src/harness-settings.js";
import type { Patch } from "../src/repair/patch.js";
import { outsideScope } from "../src/self/self-scope.js";

test("a job kind takes the numbers it names from its own entry and the others from the default", () => {
  const settings = readHarnessSettings();
  deepStrictEqual(retroNumbers(settings, "review"), { after: [5, 10, 20, 40], thenEvery: 40 });
  deepStrictEqual(retroNumbers(settings, "scenario"), { after: [5, 10, 20, 40], thenEvery: 200 });
});

test("settings that cannot be read or hold something wrong are a setup error that names the file", () => {
  const folder = mkdtempSync(join(tmpdir(), "harness-settings-"));
  try {
    const path = join(folder, "harness.yaml");
    const isSetupError = (message: RegExp) => (error: unknown) =>
      error instanceof SetupError && error.message.includes(path) && message.test(error.message);
    const refused = (text: string, message: RegExp) => {
      writeFileSync(path, text);
      throws(() => readHarnessSettings(path), isSetupError(message));
    };
    throws(() => readHarnessSettings(path), isSetupError(/cannot be read/));

    const numbers = "retro:\n  default: { after: [5, 10], thenEvery: 40 }\n";
    writeFileSync(path, numbers);
    deepStrictEqual(retroNumbers(readHarnessSettings(path), "rank"), { after: [5, 10], thenEvery: 40 });

    refused("", /does not match its schema/);
    refused("retro: [", /cannot be read/);
    refused(`${numbers}retro: {}\n`, /cannot be read/);
    refused(`${numbers}retros: 3\n`, /does not match its schema/);
    refused(`${numbers}  jobs: { reviews: { thenEvery: 3 } }\n`, /does not match its schema/);
    refused(`${numbers}  jobs: { review: { every: 3 } }\n`, /does not match its schema/);
    refused(`${numbers}  jobs: { review: { thenEvery: 0 } }\n`, /does not match its schema/);
    refused("retro:\n  default: { after: [], thenEvery: 40 }\n", /does not match its schema/);
    refused("retro:\n  default: { after: [10, 5], thenEvery: 40 }\n", /larger than the one before/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("neither a repair, a proposal nor an ability of the loop reaches the settings or their test", () => {
  const files = [
    "workflow/harness.yaml",
    "workflow/src/harness-settings.ts",
    "workflow/tests/harness-settings.test.ts",
  ];
  const patch: Patch = {
    files: files.map((path) => ({
      path,
      change: "modified",
      before: null,
      after: null,
      added: 1,
      removed: 0,
      binary: false,
    })),
    others: [],
    text: "",
    added: 3,
    removed: 0,
  };
  for (const reach of ["repair", "proposal", "ability"] as const) {
    deepStrictEqual(outsideScope(patch, reach), files);
  }
});
