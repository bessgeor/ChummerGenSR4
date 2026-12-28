// Composition root of `npm run retro -- <command>`: what the harness's model jobs can learn from
// their own runs. Exits with 0, 1 or 3 (see --help).
import { existsSync } from "node:fs";
import { composeEvalContext } from "../evals/compose-eval-context.js";
import { readRecord } from "../evals/eval-record.js";
import { goalsOpen } from "../goal/goals-here.js";
import { readHarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import { workflowPaths } from "../paths.js";
import { projectRoot } from "../project-root.js";
import { SqliteStore } from "../store/sqlite-store.js";
import { allFindings } from "./look-back.js";
import { runRetroCommand } from "./retro-commands.js";
import { readRetros } from "./retro-history.js";
import { runRetro } from "./retro-job.js";
import { recordedEnds } from "./run-ends.js";
import { recordedGoals } from "./run-goals.js";

const setupErrorStatus = 3;

/** Ctrl+C and closing the console stop the running model job. */
function interruptSignal(): AbortSignal {
  const controller = new AbortController();
  for (const signal of ["SIGINT", "SIGHUP", "SIGBREAK"] as const)
    process.once(signal, () => controller.abort());
  return controller.signal;
}

async function main(): Promise<number> {
  const root = projectRoot;
  const paths = workflowPaths(root);
  const log = (line: string) => console.log(line);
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
    openGoals: () => goalsOpen(paths),
    retros: () => readRetros(paths),
    findings: (records) => allFindings({ paths, records, now: new Date() }),
    retro: async (request) => {
      const { context, close } = composeEvalContext(root, log, interruptSignal());
      try {
        return await runRetro(context, request);
      } finally {
        close();
      }
    },
    settings: () => readHarnessSettings(),
    now: () => new Date(),
    log,
  });
}

process.exitCode = await main().catch((error: unknown) => {
  const failure = `npm run retro failed: ${(error as Error).stack ?? String(error)}`;
  console.error(error instanceof SetupError ? `Setup error: ${error.message}` : failure);
  return setupErrorStatus;
});
