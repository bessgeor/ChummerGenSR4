import type { AgentRunner } from "./agent-job.js";
import type { AgentSettings } from "./agent-settings.js";
import { ClaudeAdapter } from "./claude-adapter.js";
import { ClaudeApiAdapter } from "./claude-api-adapter.js";
import { CodexAdapter } from "./codex-adapter.js";
import { FallbackAgentRunner } from "./fallback-agent-runner.js";
import { PooledAgentRunner } from "./pooled-agent-runner.js";
import { MemoryGate } from "../host/memory-gate.js";
import type { SharedSlots } from "../host/shared-slots.js";

/** The agent runner for a thread's agent settings. */
export type AgentRunners = (settings: AgentSettings) => AgentRunner;

/** One runner, and so one model pool, per distinct agent settings; a thread keeps the settings it started with. `slots` holds all processes of the machine to the pool's size together. */
export function agentRunners(environment: NodeJS.ProcessEnv, memory: MemoryGate = MemoryGate.open(), slots?: SharedSlots): AgentRunners {
  const runners = new Map<string, AgentRunner>();
  return (settings) => {
    const key = JSON.stringify(settings);
    let runner = runners.get(key);
    if (runner === undefined) {
      const claude = new ClaudeAdapter(settings.executables.claude, environment);
      runner = new PooledAgentRunner({
        claude,
        codex: new CodexAdapter(settings.executables.codex, environment),
        // The API first, the subscription when the API cannot run the job; the CLI never bills the API key.
        "claude-api": new FallbackAgentRunner(new ClaudeApiAdapter(environment), claude),
      }, settings.modelPool, memory, slots);
      runners.set(key, runner);
    }
    return runner;
  };
}
