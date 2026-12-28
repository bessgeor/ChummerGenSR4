import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import type { GsdPath, GsdPathScript } from "./gsd-path.js";

/** Where a project stands in GSD Path: every field of its `STATE.md` that a change must name. */
const StateSchema = z.looseObject({
  phase: z.string(),
  status: z.string(),
  milestone: z.string().nullable(),
  branch: z.string().nullable(),
  archive: z.string().nullable(),
});
export type EngineState = z.infer<typeof StateSchema>;

const StepSchema = z.looseObject({
  exit_code: z.number().optional(),
  stdout: z.string().optional(),
  stderr: z.string().optional(),
});
const ReceiptSchema = z.looseObject({
  status: z.string(),
  reason: z.string().optional(),
  steps: z.array(StepSchema).default([]),
});

/** GSD Path's phases before the build, on one project: where it stands, its gates, its changes. */
export class PhaseDriver {
  constructor(
    private readonly engine: Pick<GsdPath, "run" | "variables" | "skill">,
    private readonly project: string,
  ) {}

  async head(): Promise<string> {
    const options = { cwd: this.project, env: this.engine.variables, windowsHide: true };
    return (await promisify(execFile)("git", ["rev-parse", "HEAD"], options)).stdout.trim();
  }

  /** What a script prints as JSON, whatever its exit status says. */
  private async asked(
    script: GsdPathScript,
    args: string[],
    signal: AbortSignal,
  ): Promise<unknown> {
    const { status, stdout, stderr } = await this.engine.run(script, args, this.project, signal);
    try {
      return JSON.parse(stdout);
    } catch {
      const said = (stderr.trim() || stdout.trim()).slice(-2000);
      throw new SetupError(`GSD Path's ${args[0]} ended with ${status} and no report: ${said}`);
    }
  }

  async state(signal: AbortSignal): Promise<EngineState> {
    const args = ["validate", "--repo", this.project];
    return z.looseObject({ state: StateSchema }).parse(await this.asked("state", args, signal))
      .state;
  }

  /**
   * Moves the project on. GSD Path refuses it when the state is not the one that was read, or when
   * what the phase has to leave behind is not in order.
   */
  async move(
    event: string,
    phase: string,
    status: string,
    signal: AbortSignal,
    names: { readonly milestone?: string; readonly branch?: string } = {},
  ): Promise<void> {
    const now = await this.state(signal);
    const expected = (["phase", "status", "milestone", "branch", "archive"] as const).flatMap(
      (name) => [`--expect-${name}`, now[name] ?? "null"],
    );
    const change = ["--set-phase", phase, "--set-status", status, "--event", event];
    for (const [name, value] of Object.entries(names)) change.push(`--set-${name}`, value);
    await this.asked(
      "state",
      ["transition", "--repo", this.project, ...expected, ...change],
      signal,
    );
  }

  private async gate(args: string[], signal: AbortSignal): Promise<string | null> {
    const receipt = ReceiptSchema.parse(await this.asked("workflow", args, signal));
    if (receipt.status === "complete") return null;
    const failed = receipt.steps.find((step) => (step.exit_code ?? 0) !== 0);
    const said = `${failed?.stderr ?? ""}\n${failed?.stdout ?? ""}`.trim();
    return `${receipt.reason ?? receipt.status}: ${said}`.slice(0, 4000);
  }

  /** Starts GSD Path's records of a project, which must have none, and ties them to its branch. */
  async begin(branch: string, defaultBranch: string, signal: AbortSignal): Promise<void> {
    const template = join(this.engine.skill, "templates", "state.md");
    const start = ["--template", template, "--phase", "inspect", "--require-git"];
    const DetectedSchema = z.looseObject({ wrote_state: z.boolean().default(false) });
    const said = await this.asked(
      "detect",
      ["initialize", "--repo", this.project, ...start],
      signal,
    );
    if (!DetectedSchema.parse(said).wrote_state)
      throw new SetupError(`GSD Path did not start in ${this.project}: ${JSON.stringify(said)}`);
    const base = ["--remote-default", `origin/${defaultBranch}`, "--base", await this.head()];
    const bind = ["bind-initial", "--repo", this.project, "--branch", branch, ...base];
    await this.asked("git", bind, signal);
    // GSD Path takes a branch with no other event.
    await this.move("router bound initial milestone", "inspect", "active", signal, { branch });
  }

  /** Runs a check that says what is wrong in words; null when nothing is. */
  private async checked(
    script: GsdPathScript,
    args: string[],
    signal: AbortSignal,
  ): Promise<string | null> {
    const { status, stdout, stderr } = await this.engine.run(script, args, this.project, signal);
    return status === 0 ? null : (stderr.trim() || stdout.trim()).slice(0, 4000);
  }

  /** GSD Path's check of what a phase before the plan leaves behind: what is wrong, or null. */
  handoffGap = (phase: "intent" | "research" | "decide", signal: AbortSignal) =>
    this.checked("handoffs", [phase, "--repo", this.project], signal);

  /** The Markdown files of the project that an audit has to go through. */
  async documents(signal: AbortSignal): Promise<string[]> {
    const args = ["--repo", this.project, "--emit-inventory"];
    const { status, stdout, stderr } = await this.engine.run("audit", args, this.project, signal);
    if (status !== 0) throw new SetupError(`GSD Path cannot list the documents: ${stderr.trim()}`);
    return stdout.split(/\r?\n/).filter((line) => line !== "");
  }

  /** GSD Path's check of the audit of the documents: what is wrong with it, or null. */
  auditGap = (signal: AbortSignal) =>
    this.checked(
      "audit",
      ["--repo", this.project, "--audit", ".project/research/DOCS-AUDIT.md"],
      signal,
    );

  /** GSD Path's own check of the plan and its tasks: what is wrong with them, or null. */
  planGap = (signal: AbortSignal): Promise<string | null> =>
    this.gate(["gate-plan", "--repo", this.project], signal);

  /** Approves the plan, which commits all of the engine's records on top of `head`. */
  async approvePlan(head: string, signal: AbortSignal): Promise<void> {
    const args = [
      "approve-plan",
      "--repo",
      this.project,
      "--kind",
      "plan",
      "--expected-head",
      head,
    ];
    const gap = await this.gate(args, signal);
    if (gap !== null)
      throw new SetupError(`GSD Path did not take the approval of the plan: ${gap}`);
  }
}
