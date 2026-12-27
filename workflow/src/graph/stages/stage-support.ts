import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import type { NodeName } from "../../options/arguments.js";
import type { RunOptions } from "../../options/run-options.js";
import { nextAttempts, retryLimits, retryPlan } from "../../loop/retry.js";
import type { StepMode } from "../../steps/step-outcome.js";
import type { WorkflowStateValue } from "../workflow-state.js";

const order: readonly NodeName[] = ["capture", "compare", "triage", "diagnose"];

/** Whether a thread repairs its confirmed clusters: repair is on and no single node was asked for. */
export function repairs(options: RunOptions): boolean {
  return options.repair !== null && options.only === null;
}

/** Whether a thread widens its passed repair attempts; a thread whose stored options lack the field was started without widening. */
export function widens(options: RunOptions): boolean {
  return repairs(options) && options.widening === true;
}

/**
 * Whether a thread only covers: its goal waits for a coverage goal. Both sides of its captures are the original app, so
 * there is nothing to fix; a difference only says that a case does not show the same twice.
 */
export function covers(options: RunOptions): boolean {
  return options.goal?.coverage != null;
}

/** Whether the clusters of triage are captured again before a model looks at them: only when the thread goes on to diagnose them. */
export function retakes(state: WorkflowStateValue): boolean {
  return !covers(state.options) && state.options.diagnosis && state.options.only === null && (state.triageSummary?.clusters ?? 0) > 0;
}

/**
 * Whether a thread discovers after `capture`: discovery is on for it, its inventory ran, every planned case captured and
 * compared with status 0, and triage found no cluster and no other finding. Clusters the retake dropped do not count, nor
 * does the status 1 of the captures and compares that found them.
 */
export function discovers(state: WorkflowStateValue): boolean {
  // A thread stored before discovery ran in threads, or before the inventory existed, has no such field.
  if (state.options.discovery == null || state.triageSummary === null || state.inventorySummary == null) return false;
  const triage = state.triageSummary;
  const dropped = state.retakeSummary?.dropped.length ?? 0;
  if (triage.clusters > dropped || triage.otherFindings > 0) return false;
  const highest = dropped > 0 ? 1 : 0;
  return state.plan.every((item) => (state.captures[item.name]?.status ?? 2) <= highest && (state.compares[item.name]?.status ?? 2) <= highest);
}

/**
 * Whether a thread whose goal waits for coverage discovers: discovery is on, its inventory ran, every planned case was
 * captured and compared without an execution failure. A case that does not show the same twice does not matter here: it
 * covers nothing, and would otherwise keep the others from ever covering more.
 */
export function discoversWhileHeld(state: WorkflowStateValue): boolean {
  if (state.goalWork?.coverage?.met !== false || state.options.discovery == null || state.inventorySummary == null) return false;
  if ((state.accepted?.promoted.length ?? 0) > 0) return false;
  return state.plan.every((item) => (state.captures[item.name]?.status ?? 2) <= 1 && (state.compares[item.name]?.status ?? 2) <= 1);
}

/**
 * Whether a thread works toward its goal next: it has one that no stage worked on yet, every planned case was captured and
 * compared without an execution failure, and no fix was promoted. A promoted fix changes what the screens show, so the
 * next thread, whose captures show it, goes on with the goal.
 */
export function pursuesGoal(state: WorkflowStateValue): boolean {
  if (state.options.goal == null || state.triageSummary === null || (state.goalWork ?? null) !== null) return false;
  if ((state.accepted?.promoted.length ?? 0) > 0) return false;
  return state.plan.every((item) => (state.captures[item.name]?.status ?? 2) <= 1 && (state.compares[item.name]?.status ?? 2) <= 1);
}

/** Whether a node runs its steps, only reuses recorded ones (it comes before `--only`), or is skipped. */
export function nodeMode(node: NodeName, only: NodeName | null): StepMode | "skip" {
  if (only === null || only === node) return "run";
  return order.indexOf(node) < order.indexOf(only) ? "reuse-only" : "skip";
}

export function requireStore(config: LangGraphRunnableConfig): BaseStore {
  if (config.store === undefined) throw new Error("The graph was compiled without a store.");
  return config.store;
}

/** After the last widening (or repair, when widening is off): whether a cluster may have a next attempt. */
export function retries(state: WorkflowStateValue): boolean {
  return retryPlan(state.repairs, state.widenings, retryLimits(state.options, state.agentMilliseconds)).retry.length > 0;
}

/** The `retry_repair` node: each cluster that may have a next attempt is pending again. */
export function retryRepair(state: WorkflowStateValue) {
  const plan = retryPlan(state.repairs, state.widenings, retryLimits(state.options, state.agentMilliseconds));
  return nextAttempts(plan.retry, state.repairs, state.widenings);
}
