// The scenarios of a loop's running thread, written on this machine while the thread captures and waits for the screen.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { agentRunners, type AgentRunners } from "../agents/agent-runners.js";
import { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { processGit } from "../diagnosis/source-snapshot.js";
import { lacksAhead, writeAhead } from "../discovery/ahead.js";
import { discoveryPaths, type DiscoveryPaths } from "../discovery/discovery-paths.js";
import { blockFactsReader } from "../discovery/fixture-facts.js";
import { composeDiscovery } from "../discovery/discovery-runner.js";
import { registryPaths } from "../discovery/registry.js";
import { discoveryThreadId, threadDiscoveryOptions } from "../discovery/thread-discovery.js";
import { openCheckpointSaver } from "../graph/checkpoint-database.js";
import { delay } from "../host/desktop-lane.js";
import { processMemoryGate } from "../host/memory-gate.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import type { PauseGate } from "../loop/loop-control.js";
import { modelSlots } from "../options/machine-limits.js";
import { loadProfile } from "../options/profile.js";
import { resolveRunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import { SqliteStore } from "../store/sqlite-store.js";
import { jobsPauseWithLoop, type BesideJob } from "./beside-round.js";
import { threadArguments } from "./goal-order.js";
import { parseLoopArguments } from "./loop-arguments.js";
import type { LoopDocument } from "./loop-document.js";

/** The running thread, if nothing was written ahead for it, and the finished thread whose gaps it will discover from. */
export function aheadDue(document: LoopDocument, folders: DiscoveryPaths): { readonly thread: string; readonly baseline: string } | null {
  const running = document.iterations.at(-1);
  const before = document.iterations.at(-2);
  if (running === undefined || running.endedUtc !== null || before === undefined || before.endedUtc === null) return null;
  // A thread that did not discover left something else to do first, and so its follower probably does not either.
  if (!existsSync(folders.thread(discoveryThreadId(before.thread)).document)) return null;
  return lacksAhead(discoveryThreadId(running.thread), folders) ? { thread: running.thread, baseline: before.thread } : null;
}

const hasNoHost = () => Promise.reject(new Error("A thread that writes ahead uses neither the tools nor the screen."));

/** The model jobs, each of which first waits for `beforeJob`. */
export function guarded(agents: AgentRunners, beforeJob: () => Promise<void>): AgentRunners {
  return (settings) => ({
    run: async (job) => {
      await beforeJob();
      return agents(settings).run(job);
    },
  });
}

/** The writing of the running thread's scenarios, or null when it is not due. */
export function aheadWork(repositoryRoot: string, loopFolder: string, document: LoopDocument, stopRequested: () => boolean, log: (line: string) => void, signal: AbortSignal): BesideJob | null {
  const folders = discoveryPaths(repositoryRoot);
  const due = aheadDue(document, folders);
  if (due === null) return null;
  const command = parseLoopArguments([...document.options.arguments]);
  if (command.kind !== "start") return null;
  const profile = loadProfile(process.env);
  const options = resolveRunOptions(threadArguments(command.arguments, document.iterations.at(-1)!), profile, process.env, repositoryRoot);
  if (options.discovery == null) return null;
  return {
    reason: `the scenarios of ${due.thread} are written ahead`,
    run: async (ending) => {
      const ends = AbortSignal.any([signal, ending]);
      const paths = workflowPaths(repositoryRoot);
      mkdirSync(folders.root, { recursive: true });
      const checkpointer = openCheckpointSaver(folders.checkpoints);
      const store = new SqliteStore(paths.store);
      try {
        const agents = agentRunners(process.env, processMemoryGate(profile.memory, log), modelSlots(process.env));
        // The thread itself would wait for a usage limit; what is only written ahead ends and does not hold it up.
        const quota = new QuotaWaiter(randomBytes(8).toString("hex"), () => Promise.reject(new SetupError("the usage limit was reached")), log);
        const runner = composeDiscovery({
          repositoryRoot, paths, folders, registry: registryPaths(repositoryRoot), git: processGit(repositoryRoot),
          host: { readFacts: blockFactsReader(paths.harnessRoot, paths.repositoryRoot), buildTools: hasNoHost, capture: hasNoHost, changedInputs: hasNoHost, environment: hasNoHost },
          agents: guarded(agents, jobsPauseWithLoop(loopFolder, stopRequested, ends)), quota, createScratchFolder, checkpointer, store, now: () => new Date(), log,
        });
        const gate: PauseGate = {
          folder: loopFolder, log,
          sleep: (milliseconds, during) => (stopRequested() ? Promise.reject(new SetupError("the loop was asked to stop")) : delay(milliseconds, during)),
        };
        return { reason: await writeAhead(runner, folders, discoveryThreadId(due.thread), threadDiscoveryOptions(due.baseline, options), ends, gate) };
      } finally {
        store.close();
        checkpointer.db.close();
      }
    },
  };
}
