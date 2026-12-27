import { join } from "node:path";
import { adapter } from "./adapter.js";
import { harnessRoot } from "./harness-root.js";

/** Where the workflow keeps its state and the tools it runs. */
export type WorkflowPaths = {
  /** The project's folder: the app's source, its cases and goals, and the output of the runs. */
  readonly repositoryRoot: string;
  /** The folder of the harness's own files. */
  readonly harnessRoot: string;
  readonly workflowFolder: string;
  readonly checkpoints: string;
  readonly store: string;
  readonly steps: string;
  /** Hand-over files of desktop commands, inside the repository so that every lane sees them at the same path. */
  readonly laneScratch: string;
  readonly canonicalApp: string;
  readonly candidateApp: string;
  readonly captureTools: string;
  readonly compareTools: string;
  /** Datasets, eval runs and comparisons. */
  readonly evalsFolder: string;
  /** Benchmark items, committed. */
  readonly benchmark: string;
  /** Where certificates are kept unless the profile names another folder. */
  readonly certificates: string;
  threadFolder(threadId: string): string;
};

/**
 * `harness` is given only by a test, and always by one that writes to a folder of the tools: the
 * default is the running program's own, not a scratch folder.
 */
export function workflowPaths(repositoryRoot: string, harness = harnessRoot): WorkflowPaths {
  const workflowFolder = join(repositoryRoot, "out", "workflow");
  const toolFolder = (project: string) => join(harness, "parity", "src", project, "bin", "Release", "net10.0-windows");
  return {
    repositoryRoot,
    harnessRoot: harness,
    workflowFolder,
    checkpoints: join(workflowFolder, "checkpoints.sqlite"),
    store: join(workflowFolder, "store.sqlite"),
    steps: join(workflowFolder, "steps"),
    laneScratch: join(workflowFolder, "lane-scratch"),
    canonicalApp: join(repositoryRoot, ...adapter.originalFolder.split("/")),
    candidateApp: join(repositoryRoot, "out", "candidate", "bin"),
    captureTools: toolFolder("Parity.Capture"),
    compareTools: toolFolder("Parity.Compare"),
    evalsFolder: join(repositoryRoot, "out", "evals"),
    benchmark: join(repositoryRoot, "workflow", "evals", "benchmark"),
    certificates: join(repositoryRoot, "workflow", "evals", "certificates"),
    threadFolder: (threadId) => join(workflowFolder, "threads", threadId),
  };
}
