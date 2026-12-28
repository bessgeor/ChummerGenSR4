import { publishCases, type CasePublicationDependencies } from "./case-publication.js";
import { publishFixes, type PublicationDependencies } from "./fix-publication.js";
import { publishGoals, type GoalPublicationDependencies } from "./goal-publication.js";
import type { Publication } from "./publication-document.js";
import { publishProgramVersion, type VersionPublicationDependencies } from "./program-version.js";
import { publishTunings, type TuningPublicationDependencies } from "./tuning-publication.js";

/**
 * Publishes what the loop changed, one pull request at a time: the version of the harness that runs it, its fixes, then its tunings, then its discovered cases, then its met goals. While
 * one waits for CI, nothing after it is published.
 */
export async function publishChanges(dependencies: PublicationDependencies & TuningPublicationDependencies & CasePublicationDependencies & GoalPublicationDependencies & VersionPublicationDependencies): Promise<Publication> {
  await publishProgramVersion(dependencies);
  const fixes = await publishFixes(dependencies);
  if (fixes.waiting === true) return fixes;
  const { waiting, ...tunings } = await publishTunings(dependencies);
  if (waiting === true) return { ...fixes, tunings, waiting };
  const published = { ...fixes, tunings, cases: await publishCases(dependencies) };
  const goals = await publishGoals(dependencies, published);
  return goals.failure === null && goals.goals.length === 0 ? published : { ...published, goals };
}
