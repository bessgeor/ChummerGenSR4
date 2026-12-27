// Composition root of `npm run retro -- <command>`: what the harness's model jobs can learn from
// their own runs. Exits with 0 or 3 (see --help).
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readRecord } from "../evals/eval-record.js";
import { readHarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import { workflowPaths } from "../paths.js";
import { SqliteStore } from "../store/sqlite-store.js";
import { runRetroCommand } from "./retro-commands.js";
import { recordedEnds } from "./run-ends.js";
import { recordedGoals } from "./run-goals.js";

const setupErrorStatus = 3;

async function main(): Promise<number> {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const paths = workflowPaths(root);
  return runRetroCommand(process.argv.slice(2), {
    records: async () => {
      if (!existsSync(paths.store))
        throw new SetupError(`There are no job records yet: ${paths.store} does not exist.`);
      const store = new SqliteStore(paths.store);
      try {
        // One search: pages would repeat or miss a record that a running loop stores in between.
        const items = await store.search(["eval-record"], { limit: Number.MAX_SAFE_INTEGER });
        return items.map((item) => readRecord(item.value));
      } finally {
        store.close();
      }
    },
    ends: () => recordedEnds(paths),
    goals: () => recordedGoals(paths),
    settings: () => readHarnessSettings(),
    now: () => new Date(),
    log: (line) => console.log(line),
  });
}

process.exitCode = await main().catch((error: unknown) => {
  const failure = `npm run retro failed: ${(error as Error).stack ?? String(error)}`;
  console.error(error instanceof SetupError ? `Setup error: ${error.message}` : failure);
  return setupErrorStatus;
});
