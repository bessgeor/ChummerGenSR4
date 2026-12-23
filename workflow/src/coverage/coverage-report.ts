import { z } from "zod";
import { measureNames, type CoverageGoal, type MeasureName } from "./coverage-goal.js";

const count = z.number().int().nonnegative();

const MeasureSchema = z.strictObject({
  covered: count,
  total: count,
  /** The percentage the goal asks for. */
  atLeast: z.number(),
});
export type Measure = z.infer<typeof MeasureSchema>;

export const MeasuresSchema = z.strictObject({
  controls: MeasureSchema,
  actions: MeasureSchema,
  messages: MeasureSchema,
  methods: MeasureSchema,
  characters: MeasureSchema,
});
export type Measures = z.infer<typeof MeasuresSchema>;

/** What a thread's outcome says of the coverage; `coverage.json` has the lists. */
export const CoverageOutcomeSchema = z.strictObject({
  goal: z.string().min(1),
  met: z.boolean(),
  measures: MeasuresSchema,
});
export type CoverageOutcome = z.infer<typeof CoverageOutcomeSchema>;

const ReasonCountSchema = z.strictObject({ reason: z.string(), count });

/** The thread's `coverage.json`: what is compared with the original app, and all that is not. */
export const CoverageReportSchema = z.strictObject({
  schemaVersion: z.literal(1),
  threadId: z.string().min(1),
  goal: z.string().min(1),
  met: z.boolean(),
  measures: MeasuresSchema,
  /** What the goal counts and no comparison covers. */
  uncovered: z.strictObject({
    controls: z.array(z.string()),
    actions: z.array(z.string()),
    messages: z.array(z.string()),
    methods: z.array(z.string()),
    /** Test characters that the build saves otherwise than the original, or that were not saved. */
    characters: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
  }),
  /** What the goal does not count, with why. */
  notCounted: z.strictObject({
    controls: z.array(ReasonCountSchema),
    actions: z.array(ReasonCountSchema),
    messages: z.array(ReasonCountSchema),
    /** Methods that only read or write a field. */
    fieldAccessors: count,
    methods: z.array(z.strictObject({ reason: z.string(), methods: z.array(z.string()) })),
    blindSpots: z.array(z.string()),
  }),
  /** Cases whose methods do not count, since they did not run or differ from the original. */
  casesWithoutMethods: z.array(z.string()),
});
export type CoverageReport = z.infer<typeof CoverageReportSchema>;

export function percentOf({ covered, total }: Pick<Measure, "covered" | "total">): number {
  return total === 0 ? 100 : (covered / total) * 100;
}

export function isReached(measure: Measure): boolean {
  return percentOf(measure) >= measure.atLeast;
}

/** Cut down, not rounded, so that a measure just below its goal does not read as reached. */
function shown(value: number): string {
  return `${Math.floor(value * 10) / 10}%`;
}

const words: Readonly<Record<MeasureName, string>> = {
  controls: "controls",
  actions: "actions",
  messages: "messages",
  methods: "character-model methods",
  characters: "saved characters",
};

/** Each measure in one phrase: `controls 1200 of 1982 (60.5%, needs 95%)`. */
export function describeMeasures(measures: Measures): string {
  return measureNames
    .map((name) => {
      const measure = measures[name];
      return (
        `${words[name]} ${measure.covered} of ${measure.total} ` +
        `(${shown(percentOf(measure))}, needs ${measure.atLeast}%)`
      );
    })
    .join(", ");
}

export function measureOf(
  goal: CoverageGoal,
  name: MeasureName,
  total: number,
  uncovered: number,
): Measure {
  return { covered: total - uncovered, total, atLeast: goal.atLeast[name] };
}
