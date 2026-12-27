import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { OpenSpecCli } from "../src/fixes/fix-archiver.js";

/** Does with files what the OpenSpec CLI does for a change, and accepts every one: the CLI takes a second for each call. */
export const standInOpenSpec: OpenSpecCli = (args, cwd) => {
  const changes = join(cwd, "openspec", "changes");
  if (args[0] === "new") {
    mkdirSync(join(changes, args[2]!));
    writeFileSync(join(changes, args[2]!, ".openspec.yaml"), "schema: spec-driven\ncreated: 2026-01-02\n");
  }
  if (args[0] === "archive") renameSync(join(changes, args[1]!), join(changes, "archive", `2026-01-02-${args[1]}`));
  return "";
};
