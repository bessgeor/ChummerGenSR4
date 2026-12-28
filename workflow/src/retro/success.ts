import { z } from "zod";

const text = z.string().trim().min(1);

/** A number over the rows of the table, which the program works out itself. */
const numberShape = {
  /** `share`: the percentage of rows whose field passes the test; `mean`: the field's mean. */
  number: z.enum(["share", "mean"]),
  /** The field, with dots for one inside another; of a list, any entry (share) or the sum. */
  field: text,
  /** For a share, what the field must be or contain; null for a mean. */
  test: z.enum(["is", "contains"]).nullable(),
  value: z.string().nullable(),
  better: z.enum(["lower", "higher"]),
};
const NumberSchema = z.strictObject(numberShape);
type Numbered = z.infer<typeof NumberSchema>;

/** What must not get worse while the target is reached: harm that the first number cannot show. */
const GuardSchema = z.strictObject({
  ...numberShape,
  /** The worst value that still counts as no harm. */
  limit: z.number(),
  /** What a change could spoil that this number would show. */
  why: text,
});
type Guard = z.infer<typeof GuardSchema>;

/**
 * How it shows that what a finding asks for has helped: a number today and again over the runs or
 * tasks that come later, and a second one that has to hold over the same.
 */
export const SuccessSchema = z.strictObject({
  ...numberShape,
  target: z.number(),
  /** Why this number moves when the problem is gone, and not for another reason. */
  why: text,
  guard: GuardSchema,
});
export type Success = z.infer<typeof SuccessSchema>;

/** The measure as it is stored, with what the program worked out when the finding was made. */
export const MeasuredSuccessSchema = SuccessSchema.extend({
  /** Null for a finding from before measures had one. */
  guard: GuardSchema.extend({ today: z.number() }).nullable(),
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

const at = (row: Row, { field }: Numbered): unknown[] => valuesAt(row, field.split("."));

function passes(row: Row, success: Numbered): boolean {
  const wanted = success.value ?? "";
  return at(row, success)
    .map(String)
    .some((value) => (success.test === "is" ? value === wanted : value.includes(wanted)));
}

/** The sum of a row's numbers at the field, a list counting its entries; null without any. */
function amount(row: Row, success: Numbered): number | null {
  const numbers = at(row, success).flatMap((value) => {
    if (Array.isArray(value)) return [value.length];
    return typeof value === "number" ? [value] : [];
  });
  return numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0);
}

const rounded = (value: number, digits: number): number => Number(value.toFixed(digits));

/** The number over these rows; null when they do not have it. */
export function measure(rows: readonly Row[], success: Numbered): number | null {
  if (success.number === "share") {
    if (rows.length === 0) return null;
    const passing = rows.filter((row) => passes(row, success)).length;
    return rounded((100 * passing) / rows.length, 1);
  }
  const amounts = rows.map((row) => amount(row, success)).filter((value) => value !== null);
  if (amounts.length === 0) return null;
  return rounded(amounts.reduce((sum, value) => sum + value, 0) / amounts.length, 4);
}

const isWithin = (value: number, better: Numbered["better"], limit: number): boolean =>
  better === "lower" ? value <= limit : value >= limit;
const reaches = (value: number, { better, target }: Pick<Success, "better" | "target">): boolean =>
  isWithin(value, better, target);

/** Why a number cannot be worked out over these rows; null when it can. */
function numberError(asked: Numbered, limit: number, rows: readonly Row[]): string | null {
  const { number, field, test, value } = asked;
  if (identities.includes(field)) return `its field ${field} names one row and never comes again`;
  if (number === "share" && (test === null || !value)) return "a share needs a test and a value";
  if (value !== null && value.length > longestValue)
    return `its value is longer than ${longestValue} characters, so later ones cannot repeat it`;
  if (number === "mean" && (test !== null || value !== null))
    return "a mean has no test and no value";
  if (number === "share" && (limit < 0 || limit > 100))
    return "the target or limit of a share is a percentage from 0 to 100";
  if (!rows.some((row) => at(row, asked).length > 0)) return `no row has the field ${field}`;
  return measure(rows, asked) === null ? `its field ${field} holds no numbers there` : null;
}

/** How far a limit may lie from today: 20 points of a share, or half of a mean. */
const slackPoints = 20;
const slackPart = 0.5;

/** Why a guard would not show harm; null when it can. */
function guardError(success: Success, rows: readonly Row[]): string | null {
  const { guard } = success;
  const { number, better, limit } = guard;
  const same = (["number", "field", "test", "value"] as const).every(
    (key) => guard[key] === success[key],
  );
  if (same) return "it is the number of the success itself";
  const error = numberError(guard, limit, rows);
  if (error !== null) return error;
  const today = measure(rows, guard)!;
  if (!isWithin(today, better, limit)) return `its limit ${limit} is broken today, at ${today}`;
  if (better === "higher" ? limit <= 0 : number === "share" && limit >= 100)
    return `nothing can break its limit ${limit}`;
  const slack = number === "share" ? slackPoints : slackPart * today;
  if (Math.abs(limit - today) > slack)
    return `its limit ${limit} is so far from today's ${today} that harm would pass`;
  return null;
}

/** Why a measure cannot be taken; empty when it can. `shown` are the rows that show the problem. */
export function successErrors(
  success: Success,
  rows: readonly Row[],
  shown: readonly Row[],
): string[] {
  const { field, target } = success;
  const error = numberError(success, target, rows);
  if (error !== null) return [error];
  const today = measure(rows, success)!;
  const there = measure(shown, success);
  if (there === null) return [`its field ${field} holds no numbers there`];
  if (reaches(today, success)) return [`its target ${target} is reached today, at ${today}`];
  if (reaches(there, success))
    return [`the ones it names reach its target ${target}, at ${there}, so it misses the problem`];
  const harm = guardError(success, rows);
  return harm === null ? [] : [`its guard: ${harm}`];
}

/** A rare problem needs as many rows again as it was found in, within reason. */
const fewestRows = 5;
const mostRows = 40;

/** The measure with today's number over the rows of the table. */
export function measured(success: Success, rows: readonly Row[]): MeasuredSuccess {
  const over = Math.min(Math.max(rows.length, fewestRows), mostRows);
  const guard = { ...success.guard, today: measure(rows, success.guard)! };
  return { ...success, guard, today: measure(rows, success)!, over };
}

/** Whether a finding's target is reached by now, without harm. */
export type SuccessNow =
  | { readonly state: "waiting"; readonly have: number; readonly over: number }
  | {
      readonly state: "reached" | "not reached";
      readonly value: number;
      /** What the guard is at when it is broken; null when the rows no longer hold it. */
      readonly harm?: number | null;
    };

/** Looks at the newest of the rows that came after the finding, the oldest first. */
export function successNow(success: MeasuredSuccess, later: readonly Row[]): SuccessNow {
  const { over } = success;
  // Rows without the number say nothing, such as a job whose cost is not known.
  const usable =
    success.number === "share" ? later : later.filter((row) => amount(row, success) !== null);
  if (usable.length < over) return { state: "waiting", have: usable.length, over };
  const newest = usable.slice(-over);
  const value = measure(newest, success)!;
  if (success.guard !== null) {
    const { better, limit } = success.guard;
    const guard = measure(newest, success.guard);
    if (guard === null || !isWithin(guard, better, limit))
      return { state: "not reached", value, harm: guard };
  }
  return { state: reaches(value, success) ? "reached" : "not reached", value };
}

const inUnit = (value: number, { number }: Pick<Numbered, "number">): string =>
  `${value}${number === "share" ? "%" : ""}`;

const numberText = ({ number, field, test, value }: Numbered): string =>
  number === "share" ? `share where ${field} ${test} "${value}"` : `mean ${field}`;

/** A number with where it stood and where it has to be. */
function goalText(asked: Numbered, today: number | undefined, word: string, limit: number): string {
  const now = today === undefined ? "" : `${inUnit(today, asked)} when found, `;
  const side = asked.better === "lower" ? "at most" : "at least";
  return `${numberText(asked)}: ${now}${word} ${side} ${inUnit(limit, asked)}`;
}

type Told = Omit<Success, "guard"> & {
  readonly guard: (Guard & { readonly today?: number }) | null;
  readonly today?: number;
};

/**
 * The measure in words, for example `share of verdict is reject: 40% today, target at most 10%`,
 * with what must not get worse.
 */
export function successText(success: Told): string {
  const { guard, today, target } = success;
  const text = goalText(success, today, "target", target);
  if (guard === null) return text;
  return `${text}; no harm: ${goalText(guard, guard.today, "limit", guard.limit)}`;
}

export function successNowText(now: SuccessNow, success: MeasuredSuccess): string {
  if (now.state === "waiting") return `waits for later work, ${now.have} of ${now.over}`;
  const text = `${now.state}, ${inUnit(now.value, success)} now`;
  if (now.harm === undefined || success.guard === null) return text;
  const guard = now.harm === null ? "no longer there" : `${inUnit(now.harm, success.guard)} now`;
  return `${text}; harm: ${numberText(success.guard)} is ${guard}`;
}
