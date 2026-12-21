import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { efforts, jobKinds, providers, type AgentChoice, type JobKind } from "./agent-job.js";

export const claudeBackends = ["cli", "api"] as const;
export type ClaudeBackend = (typeof claudeBackends)[number];

/** The variable that chooses the Claude backend over the profile's `claudeBackend`. */
export const claudeBackendVariable = "PARITY_CLAUDE_BACKEND";

const ChoiceSchema = z.strictObject({
  provider: z.enum(providers),
  model: z.string().min(1).nullable().optional(),
  effort: z.enum(efforts).optional(),
  // Node clamps a timer above 2^31-1 ms (35 791 minutes) to 1 ms, which would stop every job at once.
  timeoutMinutes: z.number().positive().max(35_000).optional(),
});

/** The `agents` part of the local workflow profile; every field is optional. */
export const AgentsProfileSchema = z.strictObject({
  jobs: z.strictObject({
    hypothesis: ChoiceSchema.optional(), challenge: ChoiceSchema.optional(), grade: ChoiceSchema.optional(), repair: ChoiceSchema.optional(),
    rank: ChoiceSchema.optional(), scenario: ChoiceSchema.optional(), tune: ChoiceSchema.optional(),
  }).optional(),
  modelPool: z.number().int().min(1).optional(),
  runBudgetMinutes: z.number().positive().optional(),
  executables: z.strictObject({ claude: z.string().min(1).optional(), codex: z.string().min(1).optional() }).optional(),
  /**
   * Where the jobs set to `claude` run: `cli` (the default) on the Claude Code CLI under the subscription, `api` on the
   * Claude API (`claude-api`), billed to the key in ANTHROPIC_API_KEY. The PARITY_CLAUDE_BACKEND variable overrides it.
   */
  claudeBackend: z.enum(claudeBackends).optional(),
});
export type AgentsProfile = z.infer<typeof AgentsProfileSchema>;

/** The agent settings a thread runs with; stored in its options so a resumed thread keeps them. */
export type AgentSettings = {
  readonly jobs: Readonly<Record<JobKind, AgentChoice>>;
  readonly modelPool: number;
  readonly runBudgetMinutes: number;
  readonly executables: {
    /** The Claude Code CLI: a path, or a name looked up on PATH. */
    readonly claude: string;
    /** The Codex CLI, or null for the one the SDK ships. */
    readonly codex: string | null;
  };
};

/**
 * Hypotheses on Claude, challenges on Codex, so the challenger is another provider unless the profile says
 * otherwise; grades, repairs, the discovery jobs and tuning proposals on Claude, repairs with more effort.
 */
const defaultChoices: Readonly<Record<JobKind, AgentChoice>> = {
  hypothesis: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  challenge: { provider: "codex", model: null, effort: "medium", timeoutMinutes: 30 },
  grade: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  repair: { provider: "claude", model: null, effort: "high", timeoutMinutes: 30 },
  rank: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  scenario: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  tune: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
};

function choice(kind: JobKind, configured: z.infer<typeof ChoiceSchema> | undefined, backend: ClaudeBackend): AgentChoice {
  const fallback = defaultChoices[kind];
  const chosen: AgentChoice = configured === undefined ? fallback : {
    provider: configured.provider,
    model: configured.model ?? null,
    effort: configured.effort ?? fallback.effort,
    timeoutMinutes: configured.timeoutMinutes ?? fallback.timeoutMinutes,
  };
  return backend === "api" && chosen.provider === "claude" ? { ...chosen, provider: "claude-api" } : chosen;
}

/** The Claude backend: PARITY_CLAUDE_BACKEND when it is set, else the profile's, else the CLI. */
export function claudeBackendOf(profile: AgentsProfile | undefined, environment: Readonly<Record<string, string | undefined>> = {}): ClaudeBackend {
  const variable = environment[claudeBackendVariable]?.trim().toLowerCase();
  if (variable === undefined || variable.length === 0) return profile?.claudeBackend ?? "cli";
  if (variable === "cli" || variable === "api") return variable;
  throw new SetupError(`${claudeBackendVariable} is "${environment[claudeBackendVariable]}"; it must be cli or api.`);
}

/**
 * The agent settings of the profile. With the `api` Claude backend every job set to `claude` runs on `claude-api`
 * instead; a job set to `claude-api` or `codex` keeps its provider either way.
 */
export function resolveAgentSettings(profile: AgentsProfile | undefined, environment: Readonly<Record<string, string | undefined>> = {}): AgentSettings {
  const backend = claudeBackendOf(profile, environment);
  const jobs = Object.fromEntries(jobKinds.map((kind) => [kind, choice(kind, profile?.jobs?.[kind], backend)])) as Record<JobKind, AgentChoice>;
  return {
    jobs,
    modelPool: profile?.modelPool ?? 2,
    runBudgetMinutes: profile?.runBudgetMinutes ?? 120,
    executables: { claude: profile?.executables?.claude ?? "claude", codex: profile?.executables?.codex ?? null },
  };
}
