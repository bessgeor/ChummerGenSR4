import { z } from "zod";

const status = z.enum(["merged", "not_merged"]);

/** What became of the fixes the default branch lacked: `failure` says why none could be looked at. */
const fixes = {
  failure: z.string().nullable(),
  fixes: z.array(z.strictObject({
    /** `<thread>/<cluster>`. */
    fix: z.string().min(1),
    status,
    pullRequest: z.string().nullable(),
    /** Why it was not merged, or why no merge was needed. */
    reason: z.string().nullable(),
  })),
};

/** What became of the discovered cases the default branch lacked, by the discovery that admitted them. */
export const CasesPublicationSchema = z.strictObject({
  failure: z.string().nullable(),
  discoveries: z.array(z.strictObject({
    discovery: z.string().min(1),
    /** The cases its pull request adds. */
    cases: z.array(z.string().min(1)),
    /** The cases that are not published, with why. */
    withheld: z.array(z.strictObject({ case: z.string().min(1), reason: z.string().min(1) })),
    status,
    pullRequest: z.string().nullable(),
    reason: z.string().nullable(),
  })),
});
export type CasesPublication = z.infer<typeof CasesPublicationSchema>;

/** What became of the tunings the default branch lacked, by their cycle, or `state-…` for what changed since the last one; `withheld` names what of it was not published. */
export const TuningsPublicationSchema = z.strictObject({
  failure: z.string().nullable(),
  tunings: z.array(z.strictObject({ cycle: z.string().min(1), withheld: z.array(z.string()), status, pullRequest: z.string().nullable(), reason: z.string().nullable() })),
});
export type TuningsPublication = z.infer<typeof TuningsPublicationSchema> & { readonly waiting?: true };

/** What became of the records of the met goals that the default branch lacked. */
export const GoalsPublicationSchema = z.strictObject({
  failure: z.string().nullable(),
  goals: z.array(
    z.strictObject({
      goal: z.string().min(1),
      /** The thread that met it. */
      thread: z.string().min(1),
      status,
      pullRequest: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
});
export type GoalsPublication = z.infer<typeof GoalsPublicationSchema>;

/**
 * An iteration's `publication` in `loop.json`. `waiting` says that the CI of a pull request had not ended, so no
 * other was opened. What would have come after it is then absent, as in a loop recorded before it was published.
 */
export const PublicationSchema = z.strictObject({ ...fixes, waiting: z.literal(true).optional(), tunings: TuningsPublicationSchema.optional(), cases: CasesPublicationSchema.optional(), goals: GoalsPublicationSchema.optional() });
export type Publication = z.infer<typeof PublicationSchema>;
export type FixesPublication = Omit<Publication, "cases" | "tunings" | "goals">;
