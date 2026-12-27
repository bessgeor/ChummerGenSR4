import { z } from "zod";

/** What is counted, each as the part that the cases reach in the original app. */
export const measureNames = [
  "controls",
  "actions",
  "messages",
  "tooltips",
  "methods",
  "properties",
  "characters",
] as const;
export type MeasureName = (typeof measureNames)[number];

const percent = z.number().min(0).max(100);

const pattern = z.string().refine((text) => {
  try {
    return new RegExp(text).source.length > 0;
  } catch {
    return false;
  }
}, "an exception names its items by a regular expression");

/** The items of an exception: a pattern of their names, or the names themselves. */
export const items = z.union([pattern, z.array(z.string().min(1)).min(1)]);
export type Items = z.infer<typeof items>;

/** The measure `coverage`: how much of the original app the cases reach. */
export const CoverageMeasureSchema = z.strictObject({
  tool: z.literal("coverage"),
  /** The built library that holds the character model, whose methods are counted. */
  library: z.string().regex(/^[\w.-]+\.dll$/),
  /** The app that the cases run in while they cover: the original alone, never a build. */
  measuredOn: z.literal("original"),
  /** What makes an item of each measure count, for whoever reads the goal. */
  counts: z.strictObject({
    controls: z.string().min(1),
    actions: z.string().min(1),
    messages: z.string().min(1),
    tooltips: z.string().min(1),
    methods: z.string().min(1),
    properties: z.string().min(1),
    characters: z.string().min(1),
  }),
  /** The percentage of each measure that must be covered. */
  atLeast: z.strictObject({
    controls: percent,
    actions: percent,
    messages: percent,
    tooltips: percent,
    methods: percent,
    properties: percent,
    characters: percent,
  }),
  /**
   * What a person agreed to leave out, by the names `coverage.json` lists. Nothing else
   * is left out: what no case can reach yet is counted as missing.
   */
  exceptions: z.array(
    z.strictObject({
      reason: z.string().min(1),
      /** What ends an exception that is only put off; absent for one that stays. */
      until: z.string().min(1).optional(),
      controls: items.optional(),
      actions: items.optional(),
      tooltips: items.optional(),
      methods: items.optional(),
      properties: items.optional(),
    }),
  ),
  /** What the measures cannot see, for whoever reads them. */
  blindSpots: z.array(z.string().min(1)),
});
export type CoverageMeasure = z.infer<typeof CoverageMeasureSchema>;
