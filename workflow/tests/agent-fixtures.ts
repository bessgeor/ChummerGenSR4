import type { AgentsProfile } from "../src/agents/agent-settings.js";

/**
 * The agents the fixtures were written for: every Claude job on the CLI with its provider's default model, hypotheses
 * at medium effort, as the defaults were before the API backend and the role models.
 */
export const fixtureAgents = {
  claudeBackend: "cli",
  jobs: { hypothesis: { provider: "claude", model: null, effort: "medium" }, repair: { provider: "claude", model: null }, review: { provider: "claude", model: null } },
} as const satisfies AgentsProfile;
