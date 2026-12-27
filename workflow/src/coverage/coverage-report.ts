import { z } from "zod";
import { measureNames, type MeasureName } from "./coverage-measure.js";
import type { CoverageGoal } from "../goal/goal-file.js";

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
  /** Absent in a document written before tooltips and properties were counted. */
  tooltips: MeasureSchema.optional(),
  methods: MeasureSchema,
  properties: MeasureSchema.optional(),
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

const OutOfReachSchema = z.strictObject({ reason: z.string(), count, items: z.array(z.string()) });

/** The thread's `coverage.json`: what the cases reach in the original app, and all they do not. */
export const CoverageReportSchema = z.strictObject({
  schemaVersion: z.literal(2),
  threadId: z.string().min(1),
  goal: z.string().min(1),
  met: z.boolean(),
  measures: MeasuresSchema,
  /** What the goal counts and no case covers. */
  uncovered: z.strictObject({
    controls: z.array(z.string()),
    actions: z.array(z.string()),
    messages: z.array(z.string()),
    tooltips: z.array(z.string()),
    methods: z.array(z.string()),
    properties: z.array(z.string()),
    /** Test characters that the original did not save, or not twice alike. */
    characters: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
  }),
  /** Of the uncovered, what no case can cover before the harness learns how, with what it lacks. */
  outOfReach: z.strictObject({
    controls: z.array(OutOfReachSchema),
    actions: z.array(OutOfReachSchema),
    messages: z.array(OutOfReachSchema),
    tooltips: z.array(OutOfReachSchema),
  }),
  /** What the goal leaves out by name because a person agreed to it, with why. */
  exceptions: z.array(
    z.strictObject({
      measure: z.enum(measureNames),
      reason: z.string(),
      /** What ends an exception that is only put off. */
      until: z.string().optional(),
      items: z.array(z.string()),
    }),
  ),
  /** What only the built library has: the next goal counts it on the build before its first step. */
  onlyInBuild: z
    .strictObject({ methods: z.array(z.string()), properties: z.array(z.string()) })
    .optional(),
  blindSpots: z.array(z.string()),
  /** Cases whose methods do not count: they did not run, or two runs of the original differ. */
  casesWithoutMethods: z.array(z.string()),
});
export type CoverageReport = z.infer<typeof CoverageReportSchema>;

/** The thread's `compared.json`: whether the build does what the original did in every case. */
export const ComparisonReportSchema = z.strictObject({
  schemaVersion: z.literal(1),
  threadId: z.string().min(1),
  goal: z.string().min(1),
  same: z.boolean(),
  cases: count,
  /** Cases that ran otherwise in the build, or did not run to their end. */
  differing: z.array(z.string()),
  /** Test characters the build saves otherwise than the original, or that were not saved. */
  characters: z.array(z.strictObject({ name: z.string(), reason: z.string() })),
  /** Methods and properties the original lacks, which no matching case ran in the build. */
  notRun: z.array(z.string()),
});
export type ComparisonReport = z.infer<typeof ComparisonReportSchema>;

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
  tooltips: "tooltips",
  methods: "character-model methods",
  properties: "character-model properties",
  characters: "saved characters",
};

/** Each measure in one phrase: `controls 1200 of 1982 (60.5%, needs 95%)`. */
export function describeMeasures(measures: Measures): string {
  return measureNames
    .flatMap((name) => {
      const measure = measures[name];
      if (measure === undefined) return [];
      return [
        `${words[name]} ${measure.covered} of ${measure.total} ` +
          `(${shown(percentOf(measure))}, needs ${measure.atLeast}%)`,
      ];
    })
    .join(", ");
}

export function measureOf(
  goal: CoverageGoal,
  name: MeasureName,
  total: number,
  uncovered: number,
): Measure {
  return { covered: total - uncovered, total, atLeast: goal.measure.atLeast[name] };
}
