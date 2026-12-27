import { AsyncLocalStorageProviderSingleton } from "@langchain/core/singletons";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseCheckpointSaver, BaseStore } from "@langchain/langgraph-checkpoint";
import type { GoalInput, GoalService } from "../goal/goal-service.js";
import type { GoalPhase, GoalState } from "../goal/goal-state.js";
import { recursionLimit } from "../graph/run-workflow.js";
import {
  mergeWidenings,
  type AcceptedState,
  type ClusterWidening,
  type WideningUpdate,
} from "../widening/cluster-widening.js";

const StepAnnotation = Annotation.Root({
  goal: Annotation<GoalState>(),
  accepted: Annotation<AcceptedState>(),
  widenings: Annotation<
    Record<string, ClusterWidening>,
    Record<string, WideningUpdate | null>
  >({ reducer: mergeWidenings, default: () => ({}) }),
});
export type StepState = typeof StepAnnotation.State;

export type StepGraphDependencies = {
  readonly goal: Pick<GoalService, "run" | "waitForQuota">;
  readonly checkpointer: BaseCheckpointSaver;
  readonly store: BaseStore;
};

/**
 * Runs a graph apart from the one whose node starts it. LangGraph would take it for a part of that
 * graph: a node that runs again would go on with its old end and not see its new start.
 */
export const apart = <T>(run: () => T): T =>
  AsyncLocalStorageProviderSingleton.getInstance().run(undefined as never, run) as T;

/**
 * Some phases of a goal's step as a graph of its own, each a checkpoint. It ends at the first phase
 * that is not among them. `skipped` are phases that the step passes without running them.
 */
export function stepGraph(
  { goal, checkpointer, store }: StepGraphDependencies,
  shared: Pick<GoalInput, "threadId" | "options" | "fingerprints">,
  phases: readonly GoalPhase[],
  skipped: Partial<Record<GoalPhase, GoalPhase>> = {},
) {
  const isOurs = (next: GoalState["next"]): next is GoalPhase =>
    (phases as readonly string[]).includes(next);
  const route = ({ goal: now }: StepState): "phase" | "wait" | typeof END => {
    if (now.waiting !== null) return "wait";
    return isOurs(now.next) ? "phase" : END;
  };
  const graph = new StateGraph(StepAnnotation)
    .addNode("phase", async (state: StepState, { signal }) => {
      const input = { ...shared, ...state, ...(signal === undefined ? {} : { signal }) };
      const update = await goal.run(state.goal.next as GoalPhase, input, store);
      const now = update.goal as GoalState;
      return { ...update, goal: { ...now, next: skipped[now.next as GoalPhase] ?? now.next } };
    })
    .addNode("wait", async (state: StepState, { signal }) => ({
      goal: (await goal.waitForQuota(state.goal, signal)) as GoalState,
    }))
    .addConditionalEdges(START, route, ["phase", "wait", END])
    .addConditionalEdges("phase", route, ["phase", "wait", END])
    .addConditionalEdges("wait", route, ["phase", "wait", END])
    .compile({ checkpointer });

  const configured = (id: string) => ({ configurable: { thread_id: `${shared.threadId}/${id}` } });
  const saved = async (id: string) => {
    const { values, next } = await apart(() => graph.getState(configured(id)));
    const state = "goal" in values ? (values as StepState) : null;
    return { state, isOver: next.length === 0 };
  };
  return {
    /** Where the work with this name stands; null when there is none. */
    stateOf: async (id: string) => (await saved(id)).state,
    /** Runs to the end from `start`, or when that is null from the last checkpoint. */
    run: async (id: string, start: StepState | null, signal: AbortSignal): Promise<StepState> => {
      if (start === null) {
        const { state, isOver } = await saved(id);
        if (state !== null && isOver) return state;
      }
      const options = { ...configured(id), recursionLimit, durability: "sync", signal } as const;
      return apart(() => graph.invoke(start, options));
    },
  };
}
