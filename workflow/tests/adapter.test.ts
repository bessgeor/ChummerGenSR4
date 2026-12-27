import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { adapter, adapterPath, readAdapter } from "../src/adapter.js";
import { compiledFolders, compiledFoldersText, isCompiledPath } from "../src/compiled-source.js";
import { snapshotFolders } from "../src/diagnosis/source-snapshot.js";
import { effectOrder } from "../src/inventory/call-graph.js";
import { languageFile } from "../src/inventory/language-strings.js";
import { localDataFolder } from "../src/options/profile.js";
import { workflowPaths } from "../src/paths.js";
import type { Patch } from "../src/repair/patch.js";
import { outsideScope } from "../src/self/self-scope.js";

test("the program takes from the adapter what it knew by heart before, value for value", () => {
  deepStrictEqual(adapter, {
    schemaVersion: 1,
    name: "chummergensr4",
    executable: "ChummerGenSR4.exe",
    originalFolder: "bin",
    compiledFolders: ["Chummer", "Core"],
    inputFolders: ["bin/data", "bin/lang"],
    languageFile: "bin/lang/en-us.xml",
    localDataFolder: "ChummerGenSR4",
    outsideWindows: ["frmViewer"],
  });
  deepStrictEqual([...compiledFolders], ["Chummer", "Core"]);
  equal(compiledFoldersText, "Chummer/ and Core/");
  deepStrictEqual(
    [isCompiledPath("Core/Character.cs"), isCompiledPath("bin/data/gear.xml")],
    [true, false],
  );
  deepStrictEqual([...snapshotFolders], ["Chummer", "Core", "bin/data", "bin/lang"]);
  equal(languageFile, join("bin", "lang", "en-us.xml"));
  equal(workflowPaths(join("C:", "repo")).canonicalApp, join("C:", "repo", "bin"));
  equal(localDataFolder({ LOCALAPPDATA: "local" }), join("local", "ChummerGenSR4"));
  deepStrictEqual(effectOrder, [
    "OpenFileDialog",
    "SaveFileDialog",
    "FolderBrowserDialog",
    "Process.Start",
    "PrintDocument",
    "PrintPreviewDialog",
    "frmViewer",
    "HttpWebRequest",
    "WebClient",
    "HttpClient",
    "Application.Exit",
    "Close",
    "Dispose",
  ]);
});

test("an adapter with an unknown value, a missing one or a folder outside is a setup error", () => {
  const folder = mkdtempSync(join(tmpdir(), "adapter-"));
  try {
    const path = join(folder, "adapter.json");
    const written = JSON.parse(readFileSync(adapterPath, "utf8")) as Record<string, unknown>;
    const refused = (change: Record<string, unknown>, message: RegExp) => {
      writeFileSync(path, JSON.stringify({ ...written, ...change }));
      throws(() => readAdapter(path), message);
    };
    writeFileSync(path, JSON.stringify(written));
    deepStrictEqual(readAdapter(path), adapter);
    refused({ hint: "frmCreate has a Karma page" }, /does not match its schema/);
    refused({ executable: undefined }, /does not match its schema/);
    refused({ originalFolder: "../bin" }, /does not match its schema/);
    refused({ inputFolders: ["bin/../.."] }, /does not match its schema/);
    refused({ compiledFolders: [] }, /does not match its schema/);
    throws(() => readAdapter(join(folder, "none.json")), /cannot be read/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("neither a repair, a proposal nor an ability of the loop reaches the adapter", () => {
  const files = ["workflow/adapter.json", "workflow/src/adapter.ts"];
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
    added: 2,
    removed: 0,
  };
  for (const reach of ["repair", "proposal", "ability"] as const) {
    deepStrictEqual(outsideScope(patch, reach), files);
  }
});
