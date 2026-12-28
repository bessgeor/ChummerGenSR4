import { deepStrictEqual, equal, match } from "node:assert/strict";
import { test } from "node:test";
import { RetroDocumentSchema } from "../src/retro/retro-schemas.js";
import {
  measure,
  measured,
  successErrors,
  successNow,
  successNowText,
  successText,
  type Row,
  type Success,
} from "../src/retro/success.js";

const guard: Success["guard"] = {
  number: "mean",
  field: "jobs",
  test: null,
  value: null,
  better: "higher",
  limit: 1,
  why: "Tasks without jobs do nothing.",
};
const share = (overrides: Partial<Success> = {}): Success => ({
  number: "share",
  field: "jobs.answer.verdict",
  test: "is",
  value: "reject",
  better: "lower",
  target: 20,
  why: "Rejected work is done again.",
  guard,
  ...overrides,
});
const mean = (field: string, overrides: Partial<Success> = {}): Success =>
  share({ number: "mean", field, test: null, value: null, target: 1, ...overrides });

/** A task with a job for each verdict. */
const task = (costUsd: number | null, ...verdicts: string[]): Row => ({
  task: "t",
  costUsd,
  jobs: verdicts.map((verdict) => ({ minutes: 2, answer: { verdict } })),
});
const rows = [task(1, "reject", "approve"), task(null, "approve"), task(4, "rejected")];

test("a share counts rows with a passing entry, and a mean adds up a list", () => {
  equal(measure(rows, share()), 33.3);
  equal(measure(rows, share({ test: "contains" })), 66.7);
  equal(measure(rows, mean("jobs")), 1.3333);
  equal(measure(rows, mean("jobs.minutes")), 2.6667);
  // The row whose cost is not known is left out, and does not count as free.
  equal(measure(rows, mean("costUsd")), 2.5);
  equal(measure([], share()), null);
  equal(measure(rows, mean("jobs.answer.verdict")), null);
});

test("a measure that does not show the problem is refused", () => {
  const errors = (success: Success, shown: readonly Row[] = [rows[0]!]) =>
    successErrors(success, rows, shown).join("; ");
  equal(errors(share()), "");
  equal(errors(mean("costUsd", { target: 0.5 })), "");
  match(errors(share({ target: 40 })), /target 40 is reached today, at 33.3/);
  match(errors(share(), [rows[1]!]), /misses the problem/);
  match(errors(share({ field: "jobs.answer.outcome" })), /no row has the field/);
  match(errors(share({ field: "task", value: "t" })), /never comes again/);
  match(errors(share({ target: 120 })), /from 0 to 100/);
  match(errors(share({ value: "" })), /needs a test and a value/);
  match(errors(share({ value: "x".repeat(61) })), /longer than 60/);
  match(errors(mean("jobs", { test: "is" })), /no test/);
  match(errors(mean("jobs.answer.verdict")), /holds no numbers/);
  match(errors(mean("costUsd"), [rows[1]!]), /holds no numbers/);
});

test("a guard that would not show harm is refused", () => {
  const errors = (overrides: Partial<Success["guard"]>) =>
    successErrors(share({ guard: { ...guard, ...overrides } }), rows, [rows[0]!]).join("; ");
  equal(errors({}), "");
  match(errors({ limit: 2 }), /its guard: its limit 2 is broken today, at 1.3333/);
  match(errors({ limit: 0.5 }), /so far from today's 1.3333 that harm would pass/);
  match(errors({ field: "cost" }), /its guard: no row has the field cost/);
  const { number, field, test: how, value } = share();
  match(errors({ number, field, test: how, value, limit: 30 }), /number of the success itself/);
  const approved = { number, field, test: how, value: "approve" } as const;
  equal(errors({ ...approved, limit: 50 }), "");
  match(errors({ ...approved, limit: 40 }), /harm would pass/);
  const always = { ...approved, better: "lower", limit: 100 } as const;
  match(errors(always), /nothing can break its limit 100/);
});

test("a target reached with harm is not reached", () => {
  const found = measured(share(), Array.from({ length: 5 }, () => rows[0]!));
  equal(found.guard?.today, 2);
  const later = (row: Row) => successNow(found, Array.from({ length: 5 }, () => row));
  deepStrictEqual(later(task(1, "approve")), { state: "reached", value: 0 });
  const harmed = later(task(1));
  deepStrictEqual(harmed, { state: "not reached", value: 0, harm: 0 });
  match(successNowText(harmed, found), /^not reached, 0% now; harm: mean jobs is 0 now$/);
  const gone = later({ task: "t", costUsd: 1 });
  deepStrictEqual(gone, { state: "not reached", value: 0, harm: null });
  match(successText(found), /target at most 20%; no harm: mean jobs: 2 when found, limit at least 1$/);
});

test("only enough later rows decide, and the newest of them", () => {
  const found = measured(share(), Array.from({ length: 8 }, () => rows[0]!));
  deepStrictEqual([found.today, found.over], [100, 8]);
  const good = Array.from({ length: 8 }, () => rows[1]!);
  deepStrictEqual(successNow(found, good.slice(1)), { state: "waiting", have: 7, over: 8 });
  deepStrictEqual(successNow(found, [rows[0]!, ...good]), { state: "reached", value: 0 });
  const worse = [...good, rows[0]!, rows[0]!];
  deepStrictEqual(successNow(found, worse), { state: "not reached", value: 25 });
  const costs = measured(mean("costUsd", { target: 0.5 }), rows);
  const unknown = Array.from({ length: 9 }, () => task(null, "approve"));
  deepStrictEqual(successNow(costs, unknown), { state: "waiting", have: 0, over: 5 });
});

test("retros from before findings had a measure are still read", () => {
  const finding = {
    title: "t",
    problem: "p",
    runs: [{ run: "r1", why: "w" }],
    extent: "e",
    exit: "tooling-debt",
    proposal: "p",
  };
  const old = {
    schemaVersion: 2,
    retroId: "retro-1",
    topic: "fix",
    trial: false,
    endedUtc: "2026-09-01T00:00:00.000Z",
    record: "r",
    lastUtc: "",
    open: [],
    runs: {},
    read: [],
    answer: { outcome: "findings", reason: "why", findings: [finding] },
  };
  const read = RetroDocumentSchema.parse(old);
  deepStrictEqual([read.schemaVersion, read.answer.findings[0]!.success], [4, null]);
  const { guard: _guard, ...success } = share();
  const third = RetroDocumentSchema.parse({
    ...old,
    schemaVersion: 3,
    answer: { ...old.answer, findings: [{ ...finding, success: { ...success, today: 40, over: 5 } }] },
  });
  deepStrictEqual(
    [third.schemaVersion, third.answer.findings[0]!.success?.guard, third.answer.findings[0]!.success?.today],
    [4, null, 40],
  );
  const { topic: _, ...rest } = old;
  const first = RetroDocumentSchema.parse({ ...rest, schemaVersion: 1, jobKind: "review" });
  deepStrictEqual([first.topic, first.answer.findings[0]!.success], ["review", null]);
});
