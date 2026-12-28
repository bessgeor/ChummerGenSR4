import { execFileSync } from "node:child_process";
import { z } from "zod";
import { claudeApiKeyVariable } from "../agents/claude-api-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import { GitCommandError, type BranchGit } from "../git/branch-git.js";
import { SetupError } from "../host/setup-error.js";

export type PullRequest = {
  readonly number: number;
  readonly url: string;
  readonly state: "OPEN" | "MERGED" | "CLOSED";
  /** Its head branch in the repository, and that branch's commit. */
  readonly branch: string;
  readonly headCommit: string;
  /** The branch it would be merged into. */
  readonly base: string;
  readonly body: string;
  /** `CONFLICTING` when it cannot be merged as it is; `UNKNOWN` while GitHub works it out. */
  readonly mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
};

export type GateState = "pending" | "passed" | "failed";

/** What publishing fixes needs of GitHub and of the remote repository. */
export interface PullRequestHost {
  defaultBranch(): string;
  /** Fetches a branch of the remote repository and returns its commit, or null when it does not exist. */
  fetch(branch: string): string | null;
  push(commit: string, branch: string): void;
  /** The pull requests from branches of the repository itself: anybody can open one from a fork. */
  list(): readonly PullRequest[];
  open(request: { readonly branch: string; readonly base: string; readonly title: string; readonly body: string }): PullRequest;
  /** Replaces a pull request's title and body. */
  describe(number: number, text: { readonly title: string; readonly body: string }): void;
  view(number: number): PullRequest;
  /** What members of the repository wrote under a pull request, reviews and then comments, each oldest first; others' words are left out. */
  remarks(number: number): readonly { readonly id: string; readonly body: string }[];
  /** The ends of the logs of the CI jobs that failed, were cancelled or took too long on a commit: text from a machine that ran the change, so untrusted. */
  failures(commit: string): string;
  /** The state of CI's `gate` on a commit. */
  gate(commit: string): GateState;
  /** Merges with a merge commit, and only while the pull request's head is `headCommit`. */
  merge(number: number, headCommit: string): void;
}

const remote = "origin";
const commandTimeoutMilliseconds = 120_000;
/** Git and the credential manager fail instead of waiting for an answer nobody gives, and a stalled transfer ends. */
const unattendedGit = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_HTTP_LOW_SPEED_LIMIT: "1", GIT_HTTP_LOW_SPEED_TIME: "60" };

const PullRequestSchema = z.object({
  number: z.number().int(), url: z.string(), state: z.enum(["OPEN", "MERGED", "CLOSED"]), headRefName: z.string(), headRefOid: z.string(), baseRefName: z.string(), body: z.string(),
  mergeable: z.enum(["MERGEABLE", "CONFLICTING", "UNKNOWN"]), isCrossRepository: z.boolean(),
});
const fields = "number,url,state,headRefName,headRefOid,baseRefName,body,mergeable,isCrossRepository";
const RepositorySchema = z.object({ nameWithOwner: z.string().min(1), defaultBranchRef: z.object({ name: z.string().min(1) }) });
const RemarkSchema = z.object({ id: z.string(), authorAssociation: z.string(), body: z.string() });
const RemarksSchema = z.object({ reviews: z.array(RemarkSchema), comments: z.array(RemarkSchema) });
const CheckRunsSchema = z.object({
  check_runs: z.array(z.object({ id: z.number(), name: z.string(), status: z.string(), conclusion: z.string().nullable(), app: z.object({ slug: z.string() }).nullable() })),
});

/**
 * The state of the newest `gate` run of GitHub Actions. While anything of Actions runs, a newer `gate` can follow: a
 * run that was cancelled because another started, or that skipped the tests, leaves one that says nothing.
 */
export function gateState(checkRuns: unknown): GateState {
  const runs = CheckRunsSchema.parse(checkRuns).check_runs.filter((run) => run.app?.slug === "github-actions");
  const newest = runs.filter((run) => run.name === "gate").sort((left, right) => right.id - left.id)[0];
  if (newest === undefined || runs.some((run) => run.status !== "completed")) return "pending";
  return newest.conclusion === "success" ? "passed" : "failed";
}

const keptLogLines = 150;
const keptLogCharacters = 10_000;

/** What a failed job's log says up to its last error, which the cleaning up follows, without times and colours. */
export function failureText(log: string): string {
  const lines = log.split(/\r?\n/).map((line) => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, ""));
  const at = lines.map((line) => line.startsWith("##[error]")).lastIndexOf(true);
  return lines.slice(0, at < 0 ? lines.length : at + 1).slice(-keptLogLines).join("\n").slice(-keptLogCharacters);
}

/** A job's log. gh 2.102 refuses text with colours unless a flag allows it, and an older gh knows no such flag and prints it. */
function jobLog(gh: Gh, path: string): string {
  try {
    return gh(["api", path, "--allow-escape-sequences"]);
  } catch (error) {
    if (!(error instanceof SetupError) || !error.message.includes("unknown flag")) throw error;
    return gh(["api", path]);
  }
}

function toPullRequest(value: z.infer<typeof PullRequestSchema>): PullRequest {
  return { number: value.number, url: value.url, state: value.state, branch: value.headRefName, headCommit: value.headRefOid, base: value.baseRefName, body: value.body, mergeable: value.mergeable };
}

/** Runs the GitHub CLI and returns its standard output; a failure is a setup error. */
export type Gh = (args: readonly string[], input?: string) => string;

export function processGh(repositoryRoot: string): Gh {
  return (args, input) => {
    try {
      return execFileSync("gh", [...args], {
        cwd: repositoryRoot, encoding: "utf8", windowsHide: true, timeout: commandTimeoutMilliseconds, maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
        env: childEnvironment(process.env, [claudeApiKeyVariable], { GH_PROMPT_DISABLED: "1" }), ...(input === undefined ? {} : { input }),
      });
    } catch (error) {
      const failed = error as { stderr?: string; message: string };
      throw new SetupError(`gh ${args.slice(0, 2).join(" ")} failed: ${(failed.stderr ?? "").trim() || failed.message}`);
    }
  };
}

/**
 * The branches whose pull requests the loop may merge. Every merge goes through this list, so a proposal, whose branch is
 * `loop-proposal/<id>`, cannot be merged by any part of the loop.
 */
const mergedByTheLoop = /^loop-(?:fix|tuning|cases|goal|program|self)\//;

/** GitHub through the GitHub CLI's sign-in, and the remote `origin` through git's credentials. */
export function gitHubHost(git: BranchGit, gh: Gh): PullRequestHost {
  let known: z.infer<typeof RepositorySchema> | null = null;
  const repository = () => (known ??= RepositorySchema.parse(JSON.parse(gh(["repo", "view", git(["remote", "get-url", remote]).trim(), "--json", "nameWithOwner,defaultBranchRef"]))));
  // The repository `origin` names, also when gh would take another remote of the checkout, and named, so that gh never acts on the checkout the loop runs in.
  const named = () => ["--repo", repository().nameWithOwner];
  const view = (number: number | string) => toPullRequest(PullRequestSchema.parse(JSON.parse(gh(["pr", "view", String(number), ...named(), "--json", fields]))));
  const checkRuns = (commit: string): unknown => JSON.parse(gh(["api", `repos/${repository().nameWithOwner}/commits/${commit}/check-runs?filter=latest&per_page=100`]));
  return {
    defaultBranch: () => repository().defaultBranchRef.name,
    fetch: (branch) => {
      const tracking = `refs/remotes/${remote}/${branch}`;
      if (git(["ls-remote", remote, `refs/heads/${branch}`], { env: unattendedGit }).trim().length === 0) return null;
      git(["fetch", "--quiet", "--no-tags", remote, `+refs/heads/${branch}:${tracking}`], { env: unattendedGit });
      return git(["rev-parse", "--verify", tracking]).trim();
    },
    push: (commit, branch) => void git(["push", "--quiet", remote, `${commit}:refs/heads/${branch}`], { env: unattendedGit }),
    list: () => z.array(PullRequestSchema).parse(JSON.parse(gh(["pr", "list", ...named(), "--state", "all", "--limit", "5000", "--json", fields])))
      .filter((item) => !item.isCrossRepository).map(toPullRequest),
    open: ({ branch, base, title, body }) => view(gh(["pr", "create", ...named(), "--head", branch, "--base", base, "--title", title, "--body-file", "-"], body).trim().split(/\s+/).at(-1)!),
    describe: (number, { title, body }) => void gh(["pr", "edit", String(number), ...named(), "--title", title, "--body-file", "-"], body),
    view,
    remarks: (number) => {
      const { reviews, comments } = RemarksSchema.parse(JSON.parse(gh(["pr", "view", String(number), ...named(), "--json", "reviews,comments"])));
      return [...reviews, ...comments].filter((item) => /^(?:OWNER|MEMBER|COLLABORATOR)$/.test(item.authorAssociation) && item.body.trim().length > 0).map(({ id, body }) => ({ id, body: body.trim() }));
    },
    failures: (commit) => CheckRunsSchema.parse(checkRuns(commit)).check_runs
      .filter((run) => run.app?.slug === "github-actions" && run.name !== "gate" && /^(?:failure|timed_out|cancelled)$/.test(run.conclusion ?? "")).slice(0, 3)
      .map((run) => `${run.name} (${run.conclusion}):\n${failureText(jobLog(gh, `repos/${repository().nameWithOwner}/actions/jobs/${run.id}/logs`))}`).join("\n\n"),
    gate: (commit) => gateState(checkRuns(commit)),
    merge: (number, headCommit) => {
      const { branch } = view(number);
      if (!mergedByTheLoop.test(branch)) throw new SetupError(`The loop does not merge pull requests from the branch ${branch}.`);
      gh(["pr", "merge", String(number), ...named(), "--merge", "--match-head-commit", headCommit]);
    },
  };
}

/** Whether git refused a command with the status that means "no" rather than an error. */
export function refused(error: unknown): boolean {
  return error instanceof GitCommandError && error.status === 1;
}
