import type { BranchGit } from "../git/branch-git.js";
import { isAncestor } from "../publication/merge-once-passed.js";
import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import type { Revision } from "./ability-history.js";
import { workBranch } from "./self-work.js";

/** An open proposal of an ability or a tool: the commit the loop pushed last, and its revisions. */
export type Revisable = { readonly commit: string | null; readonly revisions?: readonly Revision[] | undefined };

/** Applies only while the subscription has little room (see `subscription-use.ts`). */
export const revisionsPerDay = 3;
/** How often within a day the machine, git or a job may end the revision of the same commit before it rests; this always applies. */
export const blockedPerDay = 3;
/** How often in a row a proposal is revised for CI alone before a member of the repository has to say something. */
export const revisionsForCi = 4;

/** How many characters of what is still open a revision keeps for the next one. */
export const keptOpen = 4_000;

const day = 86_400_000;
const isEnded = (revision: Revision) => revision.outcome === "pushed" || revision.outcome === "nothing";

/** The revision that was made and whose push failed or was not recorded, or null. */
export function unpushed(proposal: Revisable): (Revision & { readonly made: string }) | null {
  const last = proposal.revisions?.at(-1);
  return last === undefined || isEnded(last) || last.made === null ? null : { ...last, made: last.made };
}

/** What the last revision of `id` wrote on top of the proposal's commit and did not push, with why, and the trial its job gave last; or null. */
export function leftWork(git: BranchGit, id: string, { commit, revisions }: Revisable): { readonly tip: string; readonly why: string; readonly trial: string | null } | null {
  const past = (revisions ?? []).filter((item) => item.commit === commit);
  const reasons = past.map((item) => item.reason ?? "it was interrupted");
  const open = [...new Set(past.flatMap((item) => item.open ?? []))].slice(-2);
  const why = [[...new Set(reasons)].join("\nand then: "), ...open.map((points) => `This was open, and may be answered by now: ${points}`)].join("\n");
  const tip = git(["for-each-ref", "--format=%(objectname)", `refs/heads/${workBranch(id)}`]).trim();
  return tip !== "" && tip !== commit && isAncestor(git, commit!, tip) ? { tip, why, trial: past.flatMap((item) => item.trial ?? []).at(-1) ?? null } : null;
}

/** What an open proposal is revised for. */
export type Objection = { readonly commit: string; /** The IDs of the remarks under it. */ readonly remarks: readonly string[]; /** In a few words, for its pull request. */ readonly what: string; readonly text: () => string };

/**
 * What speaks against an open proposal of an ability or a tool that was not answered yet: CI refused its commit, or a member of the
 * repository wrote under it. Null without one, while CI runs, when somebody else changed its branch, or when it was
 * revised often enough. A revision that is made but not pushed comes first. `isLimited` is asked once a day's revisions are used up.
 */
export function objectionTo(host: Pick<PullRequestHost, "remarks" | "gate" | "failures">, proposal: Revisable, pull: PullRequest, now: Date, isLimited: () => boolean): Objection | null {
  const revisions = proposal.revisions ?? [];
  const made = unpushed(proposal);
  if (pull.headCommit !== proposal.commit && pull.headCommit !== made?.made) return null;
  if (made !== null) return { commit: made.commit, remarks: made.remarks, what: "a push that is still to be made", text: () => "" };
  const recent = revisions.filter((item) => now.getTime() - Date.parse(item.startedUtc) < day);
  if (recent.filter((item) => !isEnded(item) && item.commit === pull.headCommit).length >= blockedPerDay) return null;
  const gate = host.gate(pull.headCommit);
  if (gate === "pending") return null;
  const ended = revisions.filter(isEnded);
  const seen = new Set<string>();
  let forCi = 0;
  for (const item of ended) {
    if (item.remarks.some((id) => !seen.has(id))) forCi = 0;
    else if (item.outcome === "pushed") forCi++;
    for (const id of item.remarks) seen.add(id);
  }
  const remarks = host.remarks(pull.number);
  const unanswered = remarks.filter((remark) => !seen.has(remark.id));
  // Told to a revision of this commit that was not pushed: whoever goes on from it, and reviews that, has to know them.
  const pushed = new Set(ended.filter((item) => item.outcome === "pushed").flatMap((item) => item.remarks));
  const told = remarks.filter((remark) => seen.has(remark.id) && !pushed.has(remark.id));
  const isRefused = gate === "failed" && forCi < revisionsForCi && !ended.some((item) => item.commit === pull.headCommit && item.outcome === "nothing");
  if (unanswered.length === 0 && !isRefused) return null;
  if (recent.length >= revisionsPerDay && isLimited()) return null;
  return {
    commit: pull.headCommit, remarks: remarks.map((remark) => remark.id),
    what: [...(gate === "failed" ? [`CI refused ${pull.headCommit.slice(0, 7)}`] : []), ...(unanswered.length > 0 ? ["a reviewer's comment"] : [])].join(" and "),
    text: () => {
      const failures = gate === "failed" ? host.failures(pull.headCommit) : "";
      return [
        ...told.map((remark) => `A member of the repository wrote under the pull request, which an earlier revision was told that was not pushed:\n${remark.body}`),
        ...unanswered.map((remark) => `A member of the repository wrote under the pull request:\n${remark.body}`),
        ...(failures === "" ? [] : [`CI refused the pull request. The ends of the logs of the jobs that failed:\n${failures}`]),
      ].join("\n\n");
    },
  };
}
