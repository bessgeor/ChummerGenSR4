import { readdirSync } from "node:fs";
import { join } from "node:path";
import { runBuild } from "../src/engine/build-loop.js";
import { changed, type GoalReplies, type GoalScript } from "./goal-fixtures.js";
import { engineBeside, type PlannedTask } from "./gsd-path-project.js";
import { file, good, wave } from "./gsd-path-wave.js";

export const second = "Core/Second.cs";
export const third = "Core/Third.cs";
const own = (preparatory: boolean) => ({
  tests: ["tests/Unit.csproj#Unit.ModelTests.Loads"],
  cases: ["build-alpha"],
  preparatory: String(preparatory),
});
export const first: PlannedTask = { id: "T001", files: [file], own: own(false) };
export const beside: PlannedTask = { id: "T002", files: [second], own: own(true) };
export const after: PlannedTask = { id: "T003", wave: 2, deps: ["T001"], files: [third], own: own(true) };

export const writes: GoalReplies = {
  "goal-dev": (call, attempt) => {
    for (const path of [third, second])
      if (call.prompt.includes(path)) return changed({ [path]: `class C${attempt} { }\r\n` })(call);
    return changed({ [file]: good })(call);
  },
};

/** An approved plan of these tasks, and its build by a harness that may be started again. */
export async function build(
  tasks: readonly PlannedTask[],
  replies: GoalReplies = writes,
  goal: GoalScript = {},
  reviews?: number,
  approvalGap: () => string | null = () => null,
) {
  const run = await wave(replies, { goal });
  const planned = await engineBeside(run.folder, run.root, tasks, reviews);
  const { project, engine, proofs } = planned;
  const records = join(run.root, "build");
  const { planOf: _, ...shared } = run.shared;
  const input = { ...shared, project, proofs, records, capacity: 2, patience: 5, approvalGap };
  return {
    ...run,
    ...planned,
    start: (signal = new AbortController().signal) =>
      runBuild({ ...run.dependencies, engine }, input, signal),
    reviews: () => readdirSync(join(project, ".project", "review")).sort(),
  };
}
