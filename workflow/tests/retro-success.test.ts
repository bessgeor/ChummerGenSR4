import { deepStrictEqual, equal, match } from "node:assert/strict";
import { test } from "node:test";
import { RetroDocumentSchema } from "../src/retro/retro-schemas.js";
import {
  measure,
  measured,
  successErrors,
  successNow,
  type Row,
  type Success,
} from "../src/retro/success.js";

const share = (overrides: Partial<Success> = {}): Success => ({
  number: "share",
  field: "jobs.answer.verdict",
  test: "is",
  value: "reject",
  better: "lower",
  target: 20,
  why: "Rejected work is done again.",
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
  deepStrictEqual([read.schemaVersion, read.answer.findings[0]!.success], [3, null]);
  const { topic: _, ...rest } = old;
  const first = RetroDocumentSchema.parse({ ...rest, schemaVersion: 1, jobKind: "review" });
  deepStrictEqual([first.topic, first.answer.findings[0]!.success], ["review", null]);
});
