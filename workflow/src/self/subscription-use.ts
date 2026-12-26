import { spawnSync } from "node:child_process";
import { billingVariables } from "../agents/claude-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import { claudeNativeBesideShim, resolveExecutable } from "../agents/executable.js";
import { z } from "zod";

/** Above how many percent of a week of the subscription the daily limits of the loop's tries apply. A person's choice. */
export const limitedAbove = 60;

const timeoutMilliseconds = 60_000;
const EventSchema = z.looseObject({
  usage_report: z.looseObject({ rate_limits: z.looseObject({ limits: z.array(z.looseObject({ kind: z.string(), percent: z.number().nullish() })) }) }),
});

/** The highest percentage of the weekly limits, of all models or some, that the output of `/usage` reports; null when it does not report them all. The session's limit counts for nothing. */
export function weeklyUse(output: string): number | null {
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith("{")) continue;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const report = EventSchema.safeParse(event);
    if (!report.success) continue;
    const weekly = report.data.usage_report.rate_limits.limits.filter((limit) => limit.kind.startsWith("weekly"));
    const percents = weekly.flatMap((limit) => limit.percent ?? []);
    if (percents.length === weekly.length && weekly.some((limit) => limit.kind === "weekly_all")) return Math.max(...percents);
  }
  return null;
}

/** Asks the Claude CLI for the weekly use of the subscription it is signed in to, which calls no model; null when it cannot say. */
export function subscriptionUse(executable: string, environment: NodeJS.ProcessEnv, run: typeof spawnSync = spawnSync): number | null {
  const program = resolveExecutable(executable, environment, claudeNativeBesideShim);
  if ("problem" in program) return null;
  const { status, stdout } = run(program.path, [
    "-p", "/usage", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--no-session-persistence", "--setting-sources", "",
  ], { env: childEnvironment(environment, billingVariables), input: "", encoding: "utf8", timeout: timeoutMilliseconds, windowsHide: true });
  return status === 0 ? weeklyUse(stdout) : null;
}

/** Whether the daily limits of the loop's tries apply now: not while the subscription has room, but when its use is unknown. */
export function hasDailyLimit(use: () => number | null, log: (line: string) => void): boolean {
  const percent = use();
  const applies = percent === null || percent > limitedAbove;
  log(`The daily limit of the loop's own tries is reached and ${applies ? "applies" : "does not apply"}: ${percent === null ? "the use of the subscription could not be read" : `${percent}% of the week's subscription is used`}.`);
  return applies;
}
