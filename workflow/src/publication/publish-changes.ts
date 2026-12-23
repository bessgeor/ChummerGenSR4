import { publishCases, type CasePublicationDependencies } from "./case-publication.js";
import { publishFixes, type PublicationDependencies } from "./fix-publication.js";
import type { Publication } from "./publication-document.js";
import { publishTunings, type TuningPublicationDependencies } from "./tuning-publication.js";

/**
 * Publishes what the loop changed, one pull request at a time: its fixes, then its tunings, then its discovered cases. While
 * one waits for CI, nothing after it is published.
 */
export async function publishChanges(dependencies: PublicationDependencies & TuningPublicationDependencies & CasePublicationDependencies): Promise<Publication> {
  const fixes = await publishFixes(dependencies);
  if (fixes.waiting === true) return fixes;
  const { waiting, ...tunings } = await publishTunings(dependencies);
  if (waiting === true) return { ...fixes, tunings, waiting };
  return { ...fixes, tunings, cases: await publishCases(dependencies) };
}
