import { pausable } from "../../loop/loop-control.js";
import { END, START, StateGraph, type LangGraphRunnableConfig } from "@langchain/langgraph";
import { recordUnmerged } from "../../goal/goal-history.js";
import type { LoopSteps } from "../workflow-graph.js";
import { requireStore } from "./stage-support.js";
import { WorkflowState, type WorkflowStateValue } from "../workflow-state.js";

/** The `conclude` stage: the merges of the promoted fixes, every cluster's disposition, the thread's outcome and `outcome.json`. */
export function buildConcludeStage(loop: LoopSteps) {
  return new StateGraph(WorkflowState)
    .addNode("conclude", pausable(async (state: WorkflowStateValue, config: LangGraphRunnableConfig) => {
      if (state.triageSummary === null) throw new Error("The thread concluded before triage.");
      const { document, path } = loop.conclude({
        threadId: state.threadId, options: state.options, plan: state.plan, captures: state.captures, compares: state.compares,
        triagePath: state.triageSummary.path, otherFindings: state.triageSummary.otherFindings, clusters: state.clusters ?? {}, check: state.diagnosisCheck ?? null,
        repairs: state.repairs ?? {}, widenings: state.widenings ?? {}, accepted: state.accepted ?? null, base: state.base ?? null, agentMilliseconds: state.agentMilliseconds ?? 0,
        startedUtc: state.startedUtc ?? null, discovery: state.threadDiscovery ?? null, inventory: state.inventorySummary ?? null, retakePath: state.retakeSummary?.path ?? null,
        goal: state.goalWork ?? null,
      });
      if (document.goal != null && Object.keys(document.goal.unmerged).length > 0)
        await recordUnmerged(requireStore(config), document.goal.name, state.threadId, document.goal.unmerged);
      return { outcome: document, outcomePath: path };
    }))
    .addEdge(START, "conclude")
    .addEdge("conclude", END);
}
