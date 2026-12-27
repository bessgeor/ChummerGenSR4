import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { harnessRoot } from "../src/harness-root.js";
import { appOptions } from "../src/steps/app-options.js";

test("the capture runner is told what it knew by heart before, value for value", () => {
  deepStrictEqual(appOptions, [
    "--canonical-exe",
    join("bin", "ChummerGenSR4.exe"),
    "--canonical-sha256",
    "9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56",
    "--support-files",
    "data,lang,settings,sheets,export,manifestdata.xml,manifestlang.xml",
    "--app-registry-key",
    "Software\\Chummer",
    "--app-registry-ignored",
    "mru,stickymru,omae",
  ]);
});

test("the capture runner knows every option it is given", () => {
  const parser = "parity/src/Parity.Capture/Run/CaptureOptionsParser.cs";
  const text = readFileSync(join(harnessRoot, parser), "utf8");
  for (const option of appOptions.filter((entry) => entry.startsWith("--"))) {
    ok(text.includes(`case "${option}":`), option);
  }
});

test("npm run parity ends as a setup error when dotnet cannot be started", () => {
  const main = join(harnessRoot, "workflow", "src", "steps", "capture-main.ts");
  const run = spawnSync(process.execPath, ["--import", "tsx", main, "--help"], {
    cwd: harnessRoot,
    encoding: "utf8",
    env: { ...process.env, PATH: "", Path: "" },
  });
  equal(run.status, 3);
  match(run.stderr, /The capture runner did not start/);
});
