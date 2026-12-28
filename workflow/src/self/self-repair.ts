import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { JobKind } from "../agents/agent-job.js";
import { GoalChangeSchema, validateChange, type GoalChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import { isExpected, NotMerged, StillWaiting, type MergeDependencies } from "../publication/merge-once-passed.js";
import { heldBack, readRepairs, recordRepair, signatureOf, type LoopFailure, type Repair } from "./failure.js";
import { reachOf, selfDevPrompt, SelfPlanSchema, selfPlanPrompt, selfPromptVersion, selfReviewPrompt, validateSelfPlan, type SelfPlan } from "./self-prompts.js";
import { commitSelfChange, mergeSelfChange, openSelfChange, selfBranch, settleProposals, waitForOthers, type SelfChange } from "./self-publication.js";
import { repairRecord, specsIn, treeWithArchived, treeWithOpen } from "./self-record.js";
import { recordName } from "./self-specs.js";
import { Ended, SelfWork, textOf, type SelfWorkDependencies } from "./self-work.js";

/** How often the developer may answer what a check or a reviewer found. */
export const maximumRounds = 4;

/** The checkout the loop runs in, and what brings a newer program into it. */
export type CheckoutDependencies = {
  /** Merges a commit of the default branch into the checkout, once the source there is known to bring something. */
  readonly update: (commit: string, defaultBranch: string) => void;
  /** Why the checkout could not take the commit, or null. */
  readonly blocker: (commit: string, defaultBranch: string) => string | null;
  /** The files of the program that are not here as the commit has them. */
  readonly programDiffers: (commit: string) => readonly string[];
  readonly bringsProgram: (commit: string) => boolean;
};

export type SelfRepairDependencies = SelfWorkDependencies & MergeDependencies & CheckoutDependencies & {
  /** `out/self/`. */
  readonly selfFolder: string;
  readonly newRepairId: () => string;
  /** The folders of the failed run that the jobs may read, and the loop's record. */
  readonly runFiles: (loopId: string) => { readonly folders: readonly string[]; readonly loopJson: string | null };
};

export const roles: readonly (readonly [string, JobKind])[] = [["Found the cause", "self-plan"], ["Wrote the change and its test", "self-dev"], ["Reviewed it", "self-review"]];

/** How long an approved repair is tried to be published. */
export const waitingMilliseconds = 7 * 86_400_000;

const waitsForReview = (pullRequest: string) => `the proposal ${pullRequest} waits for a review. It changes the code that judges the loop, so the loop may not merge it: merge or close it, then go on with the loop`;

/** Whether the loop goes on with the code the checkout now holds, and why. */
export type RepairResult = {
  readonly goOn: boolean;
  readonly reason: string;
  /** The open pull request somebody else has to merge or close, when that is what the loop waits for. */
  readonly waitsFor?: string;
  /** What it waits for could not be looked at, such as while the network is down. */
  readonly isUnknown?: boolean;
  /** Something besides the work kept it from its end, so another try is only worth it after a while. */
  readonly isCutShort?: boolean;
  /** It needs a program that is only taken in between two threads: until then this kind of work can do nothing. */
  readonly awaitsProgram?: boolean;
};

/**
 * After a failure of the loop: takes a newer program from the default branch when there is one; else finds the cause,
 * repairs it within the loop's reach, publishes the repair as a pull request, merges it once CI passed and brings it into
 * the checkout. A cause in the code that judges the loop only gets a proposal: a pull request that the loop leaves open, and
 * that the result names in `waitsFor`. What fails is the result, never an error; only an interruption is one.
 */
export async function repairAfter(dependencies: SelfRepairDependencies, failure: LoopFailure): Promise<RepairResult> {
  const { host, selfFolder, now, log, signal, names, settings } = dependencies;
  const signature = signatureOf(failure);
  let repair: Repair | null = null;
  const record = (change: Partial<Repair>) => {
    repair = { ...repair!, ...change };
    recordRepair(selfFolder, repair);
  };
  const end = (outcome: Repair["outcome"], reason: string | null) => record({ outcome, reason, endedUtc: now().toISOString() });
  const changePath = (id: string) => join(selfFolder, id, "change.json");
  /** Publishes an approved change; what a wait or a failure of GitHub interrupts goes on from here after the next failure. */
  const publish = async (change: SelfChange, commit: string, branch: string) => {
    await waitForOthers(dependencies, selfBranch(change));
    const opened = openSelfChange(dependencies, change, commit, branch, names);
    record({ pullRequest: opened.url });
    if (reachOf(change.plan) === "proposal") {
      record({ outcome: "proposed", reason: null });
      return;
    }
    log(`Repair ${change.repairId}: ${opened.url} is open; waiting for CI.`);
    await mergeSelfChange(dependencies, opened, commit);
    end("merged", null);
  };
  const waits = (pullRequest: string, before = ""): RepairResult => ({ goOn: false, reason: `${before}${waitsForReview(pullRequest)}`, waitsFor: pullRequest });
  const fetched = () => {
    const branch = host.defaultBranch();
    const commit = host.fetch(branch);
    if (commit === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
    return { branch, commit };
  };
  const update = () => {
    const { branch, commit } = fetched();
    dependencies.update(commit, branch);
  };
  try {
    const [plans, writes, reviews] = roles.map(([, kind]) => settings.jobs[kind]);
    if (writes!.provider === reviews!.provider && writes!.model === reviews!.model) return { goOn: false, reason: "the profile gives self-dev and self-review the same model" };
    // An approved repair whose publishing was interrupted goes first. Whatever becomes of it, a newer program is still taken.
    let unfinished: string | null = null;
    const waiting = readRepairs(selfFolder).filter((item) => item.outcome === "waiting").at(-1);
    if (waiting !== undefined) {
      repair = waiting;
      const { repairId, commit } = waiting;
      const change = textOf(changePath(repairId));
      const approved = change === null ? null : JSON.parse(change) as SelfChange;
      const isKept = approved !== null && commit !== null && dependencies.git(["for-each-ref", "--format=%(objectname)", `refs/${selfBranch(approved)}`]).trim() === commit;
      if (approved === null || !isKept) end("gave_up", "its record or commit is gone");
      else if (now().getTime() - Date.parse(waiting.startedUtc) > waitingMilliseconds) end("not_merged", `it could not be published within a week: ${waiting.reason ?? "unknown"}`);
      else {
        try {
          await publish(approved, commit, host.defaultBranch());
        } catch (error) {
          if (signal?.aborted === true || !(error instanceof NotMerged || isExpected(error))) throw error;
          if (error instanceof NotMerged && !(error instanceof StillWaiting)) end("not_merged", error.message);
          else {
            record({ reason: error.message });
            unfinished = `repair ${repairId} still waits to be merged (${error.message})`;
          }
        }
      }
      repair = null;
    }
    // A merge is recorded once the program is taken in, so that a failure in between is made up for at the next look.
    const merges: Repair[] = [];
    const proposals = settleProposals(host, readRepairs(selfFolder), now, (item) => (item.outcome === "merged" ? void merges.push(item) : recordRepair(selfFolder, item)));
    const recordMerges = () => merges.forEach((item) => recordRepair(selfFolder, item));
    const { branch, commit: base } = fetched();
    const blocker = dependencies.blocker(base, branch);
    if (blocker !== null) return proposals.length === 0 ? { goOn: false, reason: blocker } : waits(proposals.at(-1)!.pullRequest!, `${blocker}; and `);
    if (dependencies.bringsProgram(base)) {
      update();
      recordMerges();
      return { goOn: true, reason: `${branch} held a newer program, which the loop now runs` };
    }
    recordMerges();
    if (unfinished !== null) return { goOn: false, reason: unfinished };
    // One proposal at a time: nothing else is looked at while one is open.
    const open = proposals.at(-1);
    if (open !== undefined) return waits(open.pullRequest!);
    const differs = dependencies.programDiffers(base);
    if (differs.length > 0) return { goOn: false, reason: `the program here is not the one on ${branch}: ${differs.slice(0, 5).join(", ")}` };
    const earlier = readRepairs(selfFolder);
    const held = heldBack(earlier, signature, now());
    if (held !== null) return { goOn: false, reason: held };
    const repairId = dependencies.newRepairId();
    mkdirSync(join(selfFolder, repairId), { recursive: true });
    repair = { repairId, loopId: failure.loopId, signature, startedUtc: now().toISOString(), endedUtc: null, outcome: "running", reason: null, pullRequest: null, commit: null };
    log(`Repair ${repairId}: looking for the cause of the failure.`);
    const { folders: readable, loopJson } = dependencies.runFiles(failure.loopId);
    const work = new SelfWork(dependencies, {
      id: repairId, base, folder: join(selfFolder, repairId), subject: "repair", promptVersion: selfPromptVersion, readable,
      context: { "log.txt": `${failure.log.join("\n")}\n\nExit status: ${failure.exitStatus}\n`, ...(loopJson === null ? {} : { "loop.json": loopJson }) },
    });
    const same = earlier.filter((item) => item.signature === signature).map((item) => item.pullRequest ?? item.repairId);
    const plan = await work.answer<SelfPlan>({
      kind: "self-plan", source: { commit: base, branch: null }, schema: SelfPlanSchema, validate: (plan) => validateSelfPlan(plan, names),
      prompt: (paths) => selfPlanPrompt(paths, readable, same),
    });
    if (plan.outcome !== "repair" && plan.outcome !== "propose") throw new Ended(plan.outcome === "stuck" ? "gave_up" : plan.outcome, `${plan.cause} ${plan.reason}`);
    log(`Repair ${repairId}: ${plan.title}`);
    const name = recordName(reachOf(plan), repairId, plan.title);
    // A repair makes the program do what the specs say; a proposal may change it.
    const specs = reachOf(plan) === "proposal" ? { name, isRequired: false } : undefined;
    const { tip, output: _, ...made } = await work.change<GoalChange>({
      reach: reachOf(plan), schema: GoalChangeSchema, validate: validateChange, rounds: maximumRounds, ...(specs === undefined ? {} : { specs }),
      dev: (paths, feedback, { size, goalRules }) => selfDevPrompt(paths, readable, plan, feedback, size, specs, "failure", goalRules),
      review: (paths, diff, reviewed, _change, _since, goalRules) => selfReviewPrompt(paths, readable, plan, diff, reviewed, specs, "failure", goalRules),
    });
    const change: SelfChange = { repairId, plan, ...made, models: [plans, writes, reviews].map((choice, index) => ({ step: roles[index]![0], model: choice!.model })) };
    const written = specs === undefined ? {} : specsIn(dependencies.git, tip, name);
    const files = repairRecord(change, names, written);
    const tree = specs === undefined ? treeWithArchived(dependencies, name, files, tip) : treeWithOpen(dependencies, name, files, written, tip);
    const commit = commitSelfChange(dependencies.git, change, base, tree);
    writeFileSync(changePath(repairId), JSON.stringify(change, null, 2));
    // Keeps the commit from git's cleaning until its branch is pushed.
    dependencies.git(["update-ref", `refs/${selfBranch(change)}`, commit]);
    record({ commit, outcome: "waiting" });
    await publish(change, commit, branch);
    if (reachOf(plan) === "proposal") return waits((repair as Repair).pullRequest!);
    update();
    return { goOn: true, reason: `${(repair as Repair).pullRequest} repaired "${plan.title}"` };
  } catch (error) {
    if (signal?.aborted === true) throw error;
    const known = error instanceof Ended || error instanceof NotMerged || isExpected(error);
    const reason = known ? (error as Error).message : (error as Error).stack ?? String(error);
    const last = repair as Repair | null;
    // A usage limit and a failure of git or GitHub do not speak against another try; an approved change keeps waiting.
    if (last !== null && last.outcome !== "merged" && last.outcome !== "proposed") {
      if (error instanceof Ended) end(error.outcome as Repair["outcome"], reason);
      else if (error instanceof NotMerged && !(error instanceof StillWaiting)) end("not_merged", reason);
      else if (last.outcome === "waiting") record({ reason });
      else if (!known) end("gave_up", reason);
    }
    // What GitHub does not answer says nothing about a proposal: it still waits.
    const open = isExpected(error) ? readRepairs(selfFolder).filter((item) => item.outcome === "proposed").at(-1) : undefined;
    return { goOn: false, reason, ...(open === undefined ? {} : { waitsFor: open.pullRequest ?? open.repairId, isUnknown: true }) };
  }
}
