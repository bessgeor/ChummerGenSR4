import { publishCases, type CasePublicationDependencies } from "./case-publication.js";
import { publishFixes, type PublicationDependencies } from "./fix-publication.js";
import type { Publication } from "./publication-document.js";

/** Publishes what the loop changed, one pull request at a time: its fixes, then its discovered cases, unless a fix still waits for CI. */
export async function publishChanges(dependencies: PublicationDependencies & CasePublicationDependencies): Promise<Publication> {
  const fixes = await publishFixes(dependencies);
  if (fixes.waiting === true) return fixes;
  return { ...fixes, cases: await publishCases(dependencies) };
}
