import { join } from "node:path";
import { adapter } from "../adapter.js";

const { registryOptions } = adapter;

/** The capture runner's options that say what the app under test is; every start of it takes them. */
export const appOptions: readonly string[] = [
  "--canonical-exe",
  join(...adapter.originalFolder.split("/"), adapter.executable),
  "--canonical-sha256",
  adapter.originalSha256,
  "--support-files",
  adapter.supportFiles.join(","),
  "--app-registry-key",
  registryOptions.key,
  // An empty value would read as a missing one.
  ...(registryOptions.ignored.length === 0
    ? []
    : ["--app-registry-ignored", registryOptions.ignored.join(",")]),
];
