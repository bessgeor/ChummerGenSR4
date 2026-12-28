import { z } from "zod";

/**
 * The places a block can be named for. The first four are those of a goal and judge its work; a
 * block for `read-fixtures` only says what the project's fixture files hold.
 */
export const blockPlaces = [
  "build-task", "check-task", "close-wave", "finish", "read-fixtures",
] as const;
export type BlockPlace = (typeof blockPlaces)[number];

/** A path below a folder the request names, with / between its parts. */
export const pathBelow = z
  .string()
  .regex(
    /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\/:\p{Cc}]+(?:\/[^\\/:\p{Cc}]+)*$/u,
    "a path below the folder, with / between its parts",
  );

const text = z.string().min(1);

/**
 * What the harness writes for a block that is a separate program. A change that an existing block
 * could not read, or a field it has to heed, raises the version.
 */
export const BlockRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** The name the block was looked up by. */
  block: text,
  place: z.enum(blockPlaces),
  /** Full paths. */
  folders: z.strictObject({
    /** The project's folder, with its adapter. */
    project: text,
    /** The source the work is about: the checkout of a task, or the project's folder. */
    work: text,
    /** An empty folder for the block's files of proof. */
    proof: text,
  }),
  /** The task at hand; absent at a place that has none. */
  task: z.strictObject({ id: text, title: text }).optional(),
  /** The goal the work is for; absent at a place that has none. */
  goal: z.strictObject({ name: text, sentences: z.array(text).min(1) }).optional(),
  /** What only this place hands over. */
  input: z.json().optional(),
});
export type BlockRequest = z.infer<typeof BlockRequestSchema>;

export const BlockFindingSchema = z
  .strictObject({
    says: text,
    /** Its place in the code, below the request's `work` folder. */
    file: pathBelow.optional(),
    line: z.number().int().positive().optional(),
  })
  .refine(({ file, line }) => line === undefined || file !== undefined, "a line needs its file");
export type BlockFinding = z.infer<typeof BlockFindingSchema>;

/** What a block writes back. */
export const BlockAnswerSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    outcome: z.enum(["passed", "failed"]),
    findings: z.array(BlockFindingSchema),
    /** The files it left as proof, below the request's `proof` folder. */
    proof: z.array(pathBelow),
    /** What only this place asks for. */
    output: z.json().optional(),
  })
  .refine(
    ({ outcome, findings }) => outcome === "passed" || findings.length > 0,
    "a failed answer needs a finding that says why",
  );
export type BlockAnswer = z.infer<typeof BlockAnswerSchema>;
