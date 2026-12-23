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

/**
 * An iteration's `publication` in `loop.json`. `waiting` says that the CI of a fix's pull request had not ended, so no
 * other was opened. `cases` is then absent, as in a loop recorded before cases were published.
 */
export const PublicationSchema = z.strictObject({ ...fixes, waiting: z.literal(true).optional(), cases: CasesPublicationSchema.optional() });
export type Publication = z.infer<typeof PublicationSchema>;
export type FixesPublication = Omit<Publication, "cases">;
