import { spawnSync } from "node:child_process";
import { billingVariables } from "../agents/claude-adapter.js";
import { childEnvironment } from "../agents/child-environment.js";
import { claudeNativeBesideShim, resolveExecutable } from "../agents/executable.js";
import { z } from "zod";

/** Above how many percent of a week the subscription has little room, so that the daily limits of the loop's tries apply. A person's choice. */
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

/** How long an answer counts: a loop that waits looks every ten minutes. */
const freshMilliseconds = 60 * 60_000;

/** Whether the subscription has little room this week, which an unknown use counts as; `use` is asked once an hour at most. */
export function littleRoom(use: () => number | null, now: () => Date, log: (line: string) => void): () => boolean {
  let last: { readonly isLittle: boolean; readonly at: number } | null = null;
  return () => {
    if (last !== null && now().getTime() - last.at < freshMilliseconds) return last.isLittle;
    const percent = use();
    const isLittle = percent === null || percent > limitedAbove;
    log(percent === null ? "The use of the subscription could not be read, so the limits for little room apply."
      : `${percent}% of the week's subscription is used, so the limits for little room ${isLittle ? "apply" : "do not apply"}.`);
    last = { isLittle, at: now().getTime() };
    return isLittle;
  };
}
