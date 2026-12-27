import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import type { GsdPath } from "./gsd-path.js";
import { engineRecords } from "./proofs.js";

const StoppedSchema = z.looseObject({
  task_id: z.string().optional(),
  reason: z.string().nullish(),
  mode: z.string().nullish(),
  worktree: z.string().nullish(),
});

/** What the driver of GSD Path's build prints, as far as the harness reads it. */
const ReceiptSchema = z.looseObject({
  status: z.string(),
  questions: z.array(z.looseObject({ task_id: z.string() })).default([]),
  blocked: z.array(StoppedSchema).default([]),
  /** The wave of the repair tasks that `fix-tasks` wrote. */
  plan_wave: z.number().int().optional(),
  escalation: z.array(z.string()).default([]),
});
export type Receipt = z.infer<typeof ReceiptSchema>;
export type StoppedTask = z.infer<typeof StoppedSchema>;

export const reasonsOf = (receipt: Receipt): string =>
  receipt.blocked.map((item) => item.reason ?? "no reason").join("; ") || receipt.status;

/** The actions of GSD Path's build driver on one project. */
export class BuildDriver {
  constructor(
    private readonly engine: Pick<GsdPath, "run" | "variables">,
    private readonly project: string,
    /** How long one call waits for the tasks before it reports, in seconds. */
    private readonly patience: number,
  ) {}

  private async act(signal: AbortSignal, action: string, ...args: string[]): Promise<Receipt> {
    const given = [action, "--repo", this.project, ...args];
    const done = await this.engine.run("dispatch", given, this.project, signal);
    const { status, stdout, stderr } = done;
    try {
      return ReceiptSchema.parse(JSON.parse(stdout));
    } catch {
      const said = (stderr.trim() || stdout.trim()).slice(-2000);
      throw new SetupError(`GSD Path's ${action} ended with ${status} and no report: ${said}`);
    }
  }

  private async git(folder: string, ...args: string[]): Promise<string> {
    const options = { cwd: folder, env: this.engine.variables, windowsHide: true };
    return (await promisify(execFile)("git", args, options)).stdout.trim();
  }

  readonly head = () => this.git(this.project, "rev-parse", "HEAD");

  /** Starts, watches and takes in the tasks of a wave. */
  round(wave: number, command: string, capacity: number, signal: AbortSignal): Promise<Receipt> {
    const limits = ["--capacity", String(capacity), "--wait", String(this.patience)];
    // The tries that end here were stopped from outside; the harness has its own limit of rounds.
    const child = ["--child-command", command, "--max-attempts", "20"];
    return this.act(signal, "round", "--wave", String(wave), ...child, ...limits);
  }

  review(wave: number, cycle: number, command: string, signal: AbortSignal): Promise<Receipt> {
    const which = ["--wave", String(wave), "--cycle", String(cycle)];
    const child = ["--child-command", command, "--wait", String(this.patience)];
    return this.act(signal, "review", ...which, ...child);
  }

  /** Commits the engine's records, as its driver does after each of its own steps. */
  async keepRecords(subject: string, signal: AbortSignal): Promise<void> {
    if ((await this.git(this.project, "status", "--porcelain")) === "") return;
    const commit = ["--expected-head", await this.head(), "--subject", subject];
    const why = ["--body", "Why: persist the harness's verdict", "--allow-path", engineRecords];
    const given = ["checkpoint", "--repo", this.project, ...commit, ...why];
    const { status, stderr } = await this.engine.run("isolation", given, this.project, signal);
    if (status !== 0) throw new SetupError(`GSD Path kept no records: ${stderr.trim()}`);
  }

  /** Has the driver write tasks that repair what the review of a wave refused. */
  repairTasks(wave: number, cycle: number, signal: AbortSignal): Promise<Receipt> {
    return this.act(signal, "fix-tasks", "--wave", String(wave), "--cycle", String(cycle));
  }

  complete(signal: AbortSignal): Promise<Receipt> {
    return this.act(signal, "complete");
  }

  /** Lets a waiting task go on in the folder it has. */
  async goOn(task: string, signal: AbortSignal): Promise<void> {
    await this.act(signal, "answer", "--task-id", task, "--answer", "go on");
  }

  /**
   * Gives up the folder of a task whose command was ended from outside, so that the next round
   * starts it again. What it had done is in the harness's checkpoints.
   */
  async release(stopped: StoppedTask, signal: AbortSignal): Promise<void> {
    const { task_id: task, mode, worktree } = stopped;
    if (mode === "serial") {
      // The only task of a round works in the project's own folder, where nothing else is open.
      await this.git(this.project, "reset", "--hard", "--quiet", "HEAD");
      await this.git(this.project, "clean", "-d", "--force", "--quiet");
      return;
    }
    const branch = await this.git(worktree!, "branch", "--show-current");
    const steps = [
      ["deactivate-task", "--repo", worktree!, "--task-id", task!, "--task-branch", branch],
      ["retire", "--repo", this.project, "--worktree", worktree!, "--branch", branch, "--force"],
    ];
    for (const step of steps) {
      const { status, stderr } = await this.engine.run("isolation", step, this.project, signal);
      if (status !== 0) throw new SetupError(`GSD Path's ${step[0]} refused: ${stderr.trim()}`);
    }
  }
}
