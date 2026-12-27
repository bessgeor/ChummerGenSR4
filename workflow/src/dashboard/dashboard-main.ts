// Composition root of `npm run dashboard`: serves the loop dashboard on 127.0.0.1 until Ctrl+C. `npm run loop` starts it with a
// channel (`loop-dashboard.ts`), and it then ends when the channel closes.
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stop as stopEsbuild } from "esbuild";
import { CommandOptions } from "../evals/command-options.js";
import { readHarnessSettings } from "../harness-settings.js";
import { SetupError } from "../host/setup-error.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { loopPaths } from "../loop-driver/loop-document.js";
import { loadProfile } from "../options/profile.js";
import { workflowPaths } from "../paths.js";
import { SqliteStore } from "../store/sqlite-store.js";
import { bundleClient } from "./bundle.js";
import { createDashboardServer } from "./dashboard-server.js";
import { FileCache } from "./file-cache.js";
import { graphSources } from "./graph-sources.js";
import { GraphReader } from "./graphs.js";
import { listen, servesDashboard } from "./listen.js";
import { answerlessReader, recordReader } from "./record-cache.js";

/** How long a loop's dashboard waits for the one before it to give up the port. */
const portPatienceMilliseconds = 15_000;

/** Aborted by Ctrl+C, the console window's closing and, for a loop's dashboard, the end of the loop's process. */
function stopSignal(isOfLoop: boolean): AbortSignal {
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGHUP", "SIGBREAK"] as const) process.once(signal, () => stop.abort());
  if (isOfLoop) {
    process.once("disconnect", () => stop.abort());
    if (!process.connected) stop.abort();
  }
  return stop.signal;
}

async function main(): Promise<number> {
  const isOfLoop = process.send !== undefined;
  const stop = stopSignal(isOfLoop);
  const options = CommandOptions.parse("dashboard", process.argv.slice(2), ["port"], [], "npm run dashboard -- [--port <n>]");
  const port = options.number("port", 4318, 0, 65_535, true);
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const paths = workflowPaths(repositoryRoot);
  mkdirSync(paths.workflowFolder, { recursive: true });
  // The loop's own work comes first.
  if (isOfLoop) setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const bundle = await bundleClient();
  // Its process would stay, though nothing is bundled again.
  await stopEsbuild();
  const store = new SqliteStore(paths.store);
  const graphs = graphSources(repositoryRoot).map((source) => new GraphReader(source));
  const server = createDashboardServer({
    loops: loopPaths(repositoryRoot), lanes: () => laneDefinitions(loadProfile(process.env).lanes), threadFolder: paths.threadFolder, threadsRoot: join(paths.workflowFolder, "threads"),
    tuningCycles: join(paths.evalsFolder, "tuning", "cycles"), records: recordReader(store), store: paths.store, files: new FileCache(), graphs, bundle,
    learning: { paths, records: answerlessReader(store), settings: () => readHarnessSettings(), now: () => new Date() },
    now: () => new Date(), log: (line) => console.log(line),
  });
  const close = () => {
    for (const reader of graphs) reader.close();
    store.close();
    // An open channel would keep this process.
    if (process.connected) process.disconnect();
  };
  let served: number;
  try {
    served = await listen(server, port, isOfLoop ? portPatienceMilliseconds : 0, stop);
  } catch (error) {
    close();
    if (stop.aborted) return 0;
    if (!isOfLoop || !(await servesDashboard(port))) throw error;
    console.log(`Loop dashboard: one runs already on http://127.0.0.1:${port}/ and shows the loops of the folder it was started in.`);
    return 0;
  }
  console.log(`Loop dashboard: http://127.0.0.1:${served}/ (${isOfLoop ? "ends with the loop" : "Ctrl+C ends it"})`);
  if (!stop.aborted) await once(stop, "abort");
  server.closeAllConnections();
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  close();
  return 0;
}

process.exitCode = await main().catch((error: unknown) => {
  console.error(error instanceof SetupError ? `Setup error: ${error.message}` : `npm run dashboard failed: ${(error as Error).stack ?? String(error)}`);
  return 3;
});
