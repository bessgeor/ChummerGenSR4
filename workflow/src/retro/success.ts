import { z } from "zod";

const text = z.string().trim().min(1);

/**
 * How it shows that what a finding asks for has helped: a number over the rows of the table, which
 * the program works out itself, today and again over the runs or tasks that come later.
 */
export const SuccessSchema = z.strictObject({
  /** `share`: the percentage of rows whose field passes the test; `mean`: the field's mean. */
  number: z.enum(["share", "mean"]),
  /** The field, with dots for one inside another; of a list, any entry (share) or the sum. */
  field: text,
  /** For a share, what the field must be or contain; null for a mean. */
  test: z.enum(["is", "contains"]).nullable(),
  value: z.string().nullable(),
  better: z.enum(["lower", "higher"]),
  target: z.number(),
  /** Why this number moves when the problem is gone, and not for another reason. */
  why: text,
});
export type Success = z.infer<typeof SuccessSchema>;

/** The measure as it is stored, with what the program worked out when the finding was made. */
export const MeasuredSuccessSchema = SuccessSchema.extend({
  today: z.number(),
  /** Over how many later runs or tasks the target has to be reached. */
  over: z.number().int().positive(),
});
export type MeasuredSuccess = z.infer<typeof MeasuredSuccessSchema>;

export type Row = object;

/** Fields that name one row, so that no later row can have the same value. */
const identities: readonly string[] = [
  "run",
  "task",
  "id",
  "subject",
  "startedUtc",
  "finishedUtc",
  "jobs.name",
  "jobs.startedUtc",
];

/** A longer value is a sentence of one answer, which no later answer repeats word for word. */
const longestValue = 60;

/** What a row holds at a path; an entry of a list each, but a list at its end stays one. */
function valuesAt(value: unknown, path: readonly string[]): unknown[] {
  const [name, ...rest] = path;
  if (name === undefined) return [value];
  if (Array.isArray(value)) return value.flatMap((entry) => valuesAt(entry, path));
  if (typeof value !== "object" || value === null || !Object.hasOwn(value, name)) return [];
  return valuesAt((value as Readonly<Record<string, unknown>>)[name], rest);
}

const at = (row: Row, { field }: Success): unknown[] => valuesAt(row, field.split("."));

function passes(row: Row, success: Success): boolean {
  const wanted = success.value ?? "";
  return at(row, success)
    .map(String)
    .some((value) => (success.test === "is" ? value === wanted : value.includes(wanted)));
}

/** The sum of a row's numbers at the field, a list counting its entries; null without any. */
function amount(row: Row, success: Success): number | null {
  const numbers = at(row, success).flatMap((value) => {
    if (Array.isArray(value)) return [value.length];
    return typeof value === "number" ? [value] : [];
  });
  return numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0);
}

const rounded = (value: number, digits: number): number => Number(value.toFixed(digits));

/** The number over these rows; null when they do not have it. */
export function measure(rows: readonly Row[], success: Success): number | null {
  if (success.number === "share") {
    if (rows.length === 0) return null;
    const passing = rows.filter((row) => passes(row, success)).length;
    return rounded((100 * passing) / rows.length, 1);
  }
  const amounts = rows.map((row) => amount(row, success)).filter((value) => value !== null);
  if (amounts.length === 0) return null;
  return rounded(amounts.reduce((sum, value) => sum + value, 0) / amounts.length, 4);
}

const reaches = (value: number, { better, target }: Success): boolean =>
  better === "lower" ? value <= target : value >= target;

/** Why a measure cannot be taken; empty when it can. `shown` are the rows that show the problem. */
export function successErrors(
  success: Success,
  rows: readonly Row[],
  shown: readonly Row[],
): string[] {
  const { number, field, test, value, target } = success;
  if (identities.includes(field)) return [`its field ${field} names one row and never comes again`];
  if (number === "share" && (test === null || !value)) return ["a share needs a test and a value"];
  if (value !== null && value.length > longestValue)
    return [`its value is longer than ${longestValue} characters, so later ones cannot repeat it`];
  if (number === "mean" && (test !== null || value !== null))
    return ["a mean has no test and no value"];
  if (number === "share" && (target < 0 || target > 100))
    return ["the target of a share is a percentage from 0 to 100"];
  if (!rows.some((row) => at(row, success).length > 0)) return [`no row has the field ${field}`];
  const today = measure(rows, success);
  const there = measure(shown, success);
  if (today === null || there === null) return [`its field ${field} holds no numbers there`];
  if (reaches(today, success)) return [`its target ${target} is reached today, at ${today}`];
  if (reaches(there, success))
    return [`the ones it names reach its target ${target}, at ${there}, so it misses the problem`];
  return [];
}

/** A rare problem needs as many rows again as it was found in, within reason. */
const fewestRows = 5;
const mostRows = 40;

/** The measure with today's number over the rows of the table. */
export function measured(success: Success, rows: readonly Row[]): MeasuredSuccess {
  const over = Math.min(Math.max(rows.length, fewestRows), mostRows);
  return { ...success, today: measure(rows, success)!, over };
}

/** Whether a finding's target is reached by now. */
export type SuccessNow =
  | { readonly state: "waiting"; readonly have: number; readonly over: number }
  | { readonly state: "reached" | "not reached"; readonly value: number };

/** Looks at the newest of the rows that came after the finding, the oldest first. */
export function successNow(success: MeasuredSuccess, later: readonly Row[]): SuccessNow {
  const { over } = success;
  // Rows without the number say nothing, such as a job whose cost is not known.
  const usable =
    success.number === "share" ? later : later.filter((row) => amount(row, success) !== null);
  if (usable.length < over) return { state: "waiting", have: usable.length, over };
  const value = measure(usable.slice(-over), success)!;
  return { state: reaches(value, success) ? "reached" : "not reached", value };
}

/** The measure in words, for example `share of verdict is reject: 40% today, at most 10%`. */
export function successText(success: Success & { readonly today?: number }): string {
  const { number, field, test, value, better, target, today } = success;
  const unit = number === "share" ? "%" : "";
  const what = number === "share" ? `share where ${field} ${test} "${value}"` : `mean ${field}`;
  const now = today === undefined ? "" : `${today}${unit} when found, `;
  return `${what}: ${now}target ${better === "lower" ? "at most" : "at least"} ${target}${unit}`;
}

export function successNowText(now: SuccessNow, { number }: Success): string {
  if (now.state === "waiting") return `waits for later work, ${now.have} of ${now.over}`;
  return `${now.state}, ${now.value}${number === "share" ? "%" : ""} now`;
}
