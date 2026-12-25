import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import type { Ability, Revision } from "./ability-history.js";

export const revisionsPerDay = 3;
/** How often a proposal is revised for CI alone before a member of the repository has to say something. */
export const revisionsForCi = 4;

const day = 86_400_000;
const isEnded = (revision: Revision) => revision.outcome === "pushed" || revision.outcome === "nothing";

/** What an open proposal is revised for. */
export type Objection = { readonly commit: string; /** How many remarks were under it. */ readonly remarks: number; /** In a few words, for its pull request. */ readonly what: string; readonly text: () => string };

/**
 * What speaks against an open proposal of an ability that was not answered yet: CI refused its commit, or a member of the
 * repository wrote under it. Null without one, while CI runs, when somebody else changed its branch, or when it was
 * revised often enough.
 */
export function objectionTo(host: Pick<PullRequestHost, "remarks" | "gate" | "failures">, ability: Ability, pull: PullRequest, now: Date): Objection | null {
  const revisions = ability.revisions ?? [];
  const last = revisions.at(-1);
  // Its own push may not be recorded yet.
  if (pull.headCommit !== ability.commit && (last === undefined || isEnded(last))) return null;
  if (revisions.filter((item) => now.getTime() - Date.parse(item.startedUtc) < day).length >= revisionsPerDay) return null;
  const gate = host.gate(pull.headCommit);
  if (gate === "pending") return null;
  const ended = revisions.filter(isEnded);
  const seen = Math.max(0, ...ended.map((item) => item.remarks));
  const remarks = host.remarks(pull.number);
  const unanswered = remarks.slice(seen);
  const isAnswered = ended.some((item) => item.commit === pull.headCommit && item.outcome === "nothing");
  const isRefused = gate === "failed" && !isAnswered && ended.filter((item) => item.remarks === seen && item.outcome === "pushed").length < revisionsForCi;
  if (unanswered.length === 0 && !isRefused) return null;
  return {
    commit: pull.headCommit, remarks: remarks.length,
    what: [...(gate === "failed" ? [`CI refused ${pull.headCommit.slice(0, 7)}`] : []), ...(unanswered.length > 0 ? ["a reviewer's comment"] : [])].join(" and "),
    text: () => [
      ...unanswered.map((remark) => `A member of the repository wrote under the pull request:\n${remark}`),
      ...(gate === "failed" ? [`CI refused the pull request. The ends of the logs of the jobs that failed:\n${host.failures(pull.headCommit)}`] : []),
    ].join("\n\n"),
  };
}
