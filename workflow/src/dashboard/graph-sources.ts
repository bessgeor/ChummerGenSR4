import { discoveryPaths } from "../discovery/discovery-paths.js";
import { inertGraphs } from "../loop-driver/graph-structure.js";
import { loopPaths } from "../loop-driver/loop-document.js";
import { workflowPaths } from "../paths.js";
import { tuningCheckpoints } from "../tuning/tuning-runner.js";
import type { GraphSource } from "./graphs.js";

/** The four graphs a loop runs, each on its own checkpoint file. */
export function graphSources(repositoryRoot: string): GraphSource[] {
  const workflow = workflowPaths(repositoryRoot);
  return [
    { kind: "loop", checkpoints: loopPaths(repositoryRoot).checkpoints, compile: (checkpointer) => inertGraphs.loop().compile(checkpointer === undefined ? {} : { checkpointer }) },
    { kind: "workflow", checkpoints: workflow.checkpoints, compile: (checkpointer) => inertGraphs.workflow().compile(checkpointer === undefined ? {} : { checkpointer }) },
    {
      kind: "discovery", checkpoints: discoveryPaths(repositoryRoot).checkpoints,
      compile: (checkpointer) => inertGraphs.discovery().compile(checkpointer === undefined ? {} : { checkpointer }),
    },
    {
      kind: "tuning", checkpoints: tuningCheckpoints(workflow.evalsFolder),
      compile: (checkpointer) => inertGraphs.tuning().compile(checkpointer === undefined ? {} : { checkpointer }),
    },
  ];
}
