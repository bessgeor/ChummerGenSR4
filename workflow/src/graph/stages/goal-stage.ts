import { END, START, StateGraph, type LangGraphRunnableConfig } from "@langchain/langgraph";
import type { GivenGoalInput, GoalUpdate } from "../../goal/goal-service.js";
import type { GoalPhase } from "../../goal/goal-state.js";
import { pausable } from "../../loop/loop-control.js";
import type { GoalSteps } from "../workflow-graph.js";
import { WorkflowState, type WorkflowStateValue } from "../workflow-state.js";
import { requireStore } from "./stage-support.js";

function goalInput(state: WorkflowStateValue, config: LangGraphRunnableConfig): GivenGoalInput {
  const { goalWork: goal, accepted, fingerprints, threadId, options, widenings } = state;
  if (goal == null || accepted === null || fingerprints === null) {
    throw new Error("The goal stage was not prepared.");
  }
  return {
    threadId,
    options,
    fingerprints,
    goal,
    accepted,
    widenings,
    ...(config.signal === undefined ? {} : { signal: config.signal }),
  };
}

function applyGoal({ goal, ...rest }: GoalUpdate) {
  return { goalWork: goal, ...rest };
}

/** The node a goal's state is sent to: a wait, its next phase, or the end of the stage. */
export function goalRoute(
  state: WorkflowStateValue,
): GoalPhase | "wait_for_goal_quota" | "finish_goal" {
  const goal = state.goalWork;
  if (goal == null) throw new Error("The goal stage was not prepared.");
  if (goal.waiting !== null) return "wait_for_goal_quota";
  return goal.status === "working" ? goal.next : "finish_goal";
}

/**
 * The `goal` stage. In a thread that only covers, `prepare_goal` measures what the cases cover on
 * the original app and ends the stage. Otherwise `cover` compares the build with the original in
 * every case, until a thread found them alike, and ends the stage when they differ. `assess` measures the accepted source on its compiled code and starts a step
 * while the goal is not reached, and `route_goal` sends the step to its next phase, one node each,
 * so a stopped thread repeats only the phase it was in:
 *
 * plan_step ⇄ challenge → develop → check → review → prove → widen → promote → assess
 *
 * Before the thread's first step `test_baseline` runs the app's tests on the accepted source.
 * A phase that finds something wrong goes back to `develop` with what it found, and a step that
 * ran out of rounds or time goes to `roll_back`, then `assess`. When the compiled code reaches the
 * goal, `audit` looks for what the measure cannot see before the goal is called met.
 * `finish_goal` writes `goal.json`.
 */
export function buildGoalStage(goal: GoalSteps) {
  const phase = (name: GoalPhase) =>
    pausable(async (state: WorkflowStateValue, config: LangGraphRunnableConfig) =>
      applyGoal(await goal.run(name, goalInput(state, config), requireStore(config))),
    );
  return new StateGraph(WorkflowState)
    .addNode(
      "prepare_goal",
      pausable(async (state: WorkflowStateValue, config: LangGraphRunnableConfig) => {
        const { threadId, options, plan, captures, fingerprints, diagnosisCheck } = state;
        if (fingerprints === null) throw new Error("The goal stage ran before the build.");
        const runs = plan
          .flatMap((item) => (captures[item.name] === undefined ? [] : [captures[item.name]!]))
          .map(({ runFolder, status }) => ({ runFolder, status }));
        return applyGoal(
          await goal.prepare({
            threadId,
            options,
            fingerprints,
            accepted: state.accepted ?? null,
            branch: state.base?.branch ?? null,
            candidateRuns: [
              ...runs,
              ...(diagnosisCheck == null
                ? []
                : [
                    {
                      runFolder: diagnosisCheck.runFolder,
                      status: diagnosisCheck.execution.status,
                    },
                  ]),
            ],
            ...(config.signal === undefined ? {} : { signal: config.signal }),
          }),
        );
      }),
    )
    .addNode(
      "route_goal",
      pausable(() => ({})),
    )
    .addNode("cover", phase("cover"))
    .addNode("assess", phase("assess"))
    .addNode("audit", phase("audit"))
    .addNode("test_baseline", phase("test_baseline"))
    .addNode("plan_step", phase("plan_step"))
    .addNode("challenge", phase("challenge"))
    .addNode("develop", phase("develop"))
    .addNode("check", phase("check"))
    .addNode("review", phase("review"))
    .addNode("prove", phase("prove"))
    .addNode("widen", phase("widen"))
    .addNode("promote", phase("promote"))
    .addNode("roll_back", phase("roll_back"))
    .addNode(
      "wait_for_goal_quota",
      pausable(async (state: WorkflowStateValue, config: LangGraphRunnableConfig) => ({
        goalWork: await goal.waitForQuota(state.goalWork!, config.signal),
      })),
    )
    .addNode(
      "finish_goal",
      pausable((state: WorkflowStateValue) =>
        goal.finish({
          threadId: state.threadId,
          goal: state.goalWork!,
          widenings: state.widenings,
          accepted: state.accepted ?? null,
          earlierWidenings: state.earlierWidenings ?? [],
        }),
      ),
    )
    .addEdge(START, "prepare_goal")
    .addEdge("prepare_goal", "route_goal")
    .addConditionalEdges("route_goal", goalRoute, [
      "cover",
      "assess",
      "audit",
      "test_baseline",
      "plan_step",
      "challenge",
      "develop",
      "check",
      "review",
      "prove",
      "widen",
      "promote",
      "roll_back",
      "wait_for_goal_quota",
      "finish_goal",
    ])
    .addEdge("cover", "route_goal")
    .addEdge("assess", "route_goal")
    .addEdge("audit", "route_goal")
    .addEdge("test_baseline", "route_goal")
    .addEdge("plan_step", "route_goal")
    .addEdge("challenge", "route_goal")
    .addEdge("develop", "route_goal")
    .addEdge("check", "route_goal")
    .addEdge("review", "route_goal")
    .addEdge("prove", "route_goal")
    .addEdge("widen", "route_goal")
    .addEdge("promote", "route_goal")
    .addEdge("roll_back", "route_goal")
    .addEdge("wait_for_goal_quota", "route_goal")
    .addEdge("finish_goal", END);
}
