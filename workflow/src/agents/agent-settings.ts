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
    rank: ChoiceSchema.optional(), scenario: ChoiceSchema.optional(), tune: ChoiceSchema.optional(), review: ChoiceSchema.optional(),
    "goal-inspect": ChoiceSchema.optional(), "goal-define": ChoiceSchema.optional(),
    "goal-research": ChoiceSchema.optional(), "goal-decide": ChoiceSchema.optional(),
    "goal-plan": ChoiceSchema.optional(), "goal-challenge": ChoiceSchema.optional(), "goal-dev": ChoiceSchema.optional(),
    "goal-review": ChoiceSchema.optional(), "goal-audit": ChoiceSchema.optional(),
    "self-plan": ChoiceSchema.optional(), "self-dev": ChoiceSchema.optional(), "self-review": ChoiceSchema.optional(),
    retro: ChoiceSchema.optional(),
  }).optional(),
  modelPool: z.number().int().min(1).optional(),
  runBudgetMinutes: z.number().positive().optional(),
  executables: z.strictObject({ claude: z.string().min(1).optional(), codex: z.string().min(1).optional() }).optional(),
  /**
   * Where the jobs set to `claude` run: `api` (the default) on the Claude API (`claude-api`), billed to the key in
   * ANTHROPIC_API_KEY and falling back to the CLI when the API cannot run a job, or `cli` on the Claude Code CLI under the
   * subscription alone. The PARITY_CLAUDE_BACKEND variable overrides it.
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

/** The models of the default roles; a job whose model is null runs on its provider's default model. */
export const roleModels = { hypothesis: "claude-fable-5-2", repair: "claude-sonnet-5-6", review: "claude-opus-5-6" } as const;

/**
 * Hypotheses on Claude Fable, challenges on Codex, so the challenger is another provider unless the profile says
 * otherwise; repairs on Claude Sonnet, with more effort, and their reviews on Claude Opus; grades, the discovery jobs
 * and tuning proposals on Claude's default model. The jobs of a goal have the same roles: Fable plans, Sonnet writes, Opus
 * challenges, reviews and audits; so have the jobs that repair the workflow's own code.
 * Before the plan Sonnet reads the project, Fable defines and decides, and Opus researches.
 * Retros run on Opus: in a trial it found what Fable found, faster and for less.
 */
const defaultChoices: Readonly<Record<JobKind, AgentChoice>> = {
  hypothesis: { provider: "claude", model: roleModels.hypothesis, effort: "high", timeoutMinutes: 30 },
  challenge: { provider: "codex", model: null, effort: "medium", timeoutMinutes: 30 },
  grade: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  repair: { provider: "claude", model: roleModels.repair, effort: "high", timeoutMinutes: 30 },
  rank: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  scenario: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  tune: { provider: "claude", model: null, effort: "medium", timeoutMinutes: 30 },
  review: { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 30 },
  "goal-inspect": { provider: "claude", model: roleModels.repair, effort: "high", timeoutMinutes: 60 },
  "goal-define": { provider: "claude", model: roleModels.hypothesis, effort: "high", timeoutMinutes: 45 },
  "goal-research": { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 45 },
  "goal-decide": { provider: "claude", model: roleModels.hypothesis, effort: "high", timeoutMinutes: 45 },
  "goal-plan": { provider: "claude", model: roleModels.hypothesis, effort: "high", timeoutMinutes: 45 },
  "goal-challenge": { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 30 },
  "goal-dev": { provider: "claude", model: roleModels.repair, effort: "high", timeoutMinutes: 90 },
  "goal-review": { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 45 },
  "goal-audit": { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 45 },
  "self-plan": { provider: "claude", model: roleModels.hypothesis, effort: "high", timeoutMinutes: 30 },
  "self-dev": { provider: "claude", model: roleModels.repair, effort: "high", timeoutMinutes: 45 },
  "self-review": { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 30 },
  retro: { provider: "claude", model: roleModels.review, effort: "high", timeoutMinutes: 30 },
};

function choice(kind: JobKind, configured: z.infer<typeof ChoiceSchema> | undefined, backend: ClaudeBackend): AgentChoice {
  const fallback = defaultChoices[kind];
  const chosen: AgentChoice = configured === undefined ? fallback : {
    provider: configured.provider,
    // A configured job of the default provider keeps the role's model unless it names one; null asks for the provider's default.
    model: configured.model === undefined ? (configured.provider === fallback.provider ? fallback.model : null) : configured.model,
    effort: configured.effort ?? fallback.effort,
    timeoutMinutes: configured.timeoutMinutes ?? fallback.timeoutMinutes,
  };
  return backend === "api" && chosen.provider === "claude" ? { ...chosen, provider: "claude-api" } : chosen;
}

/** The Claude backend: PARITY_CLAUDE_BACKEND when it is set, else the profile's, else the API. */
export function claudeBackendOf(profile: AgentsProfile | undefined, environment: Readonly<Record<string, string | undefined>> = {}): ClaudeBackend {
  const variable = environment[claudeBackendVariable]?.trim().toLowerCase();
  if (variable === undefined || variable.length === 0) return profile?.claudeBackend ?? "api";
  if (variable === "cli" || variable === "api") return variable;
  throw new SetupError(`${claudeBackendVariable} is "${environment[claudeBackendVariable]}"; it must be cli or api.`);
}

/**
 * The agent settings of the profile. With the `api` Claude backend, the default, every job set to `claude` runs on
 * `claude-api` instead, which falls back to the CLI; a job set to `claude-api` or `codex` keeps its provider either way.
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
