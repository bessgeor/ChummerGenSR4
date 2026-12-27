/**
 * A copy of the environment without the named variables (compared without case, as Windows does) and with the
 * given additions; variables without a value are left out.
 */
export function childEnvironment(environment: NodeJS.ProcessEnv, remove: readonly string[], add: Readonly<Record<string, string>> = {}): Record<string, string> {
  const removed = new Set(remove.map((name) => name.toUpperCase()));
  const copy: Record<string, string> = {};
  for (const [name, value] of Object.entries(environment)) {
    if (value !== undefined && !removed.has(name.toUpperCase())) copy[name] = value;
  }
  return { ...copy, ...add };
}

/** Variables that would bill a job to an API key or another cloud account instead of the subscription. */
export const billingVariables = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];

const secret = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

/** `childEnvironment` without the variables whose name says that they hold a key, and without those that bill. */
export function keylessEnvironment(environment: NodeJS.ProcessEnv, remove: readonly string[] = [], add: Readonly<Record<string, string>> = {}): Record<string, string> {
  return childEnvironment(environment, [...Object.keys(environment).filter((name) => secret.test(name)), ...billingVariables, ...remove], add);
}
