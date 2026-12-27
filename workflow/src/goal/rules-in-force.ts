import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ReviewRule } from "../repair/review-rules.js";
import { goalRecordPath, readGoals } from "./met-goal.js";

/**
 * The review rules that the approved goals of a project declare: all of a goal that is not met, and
 * those that last of one the repository records as met.
 */
export function rulesInForce(projectRoot: string): readonly ReviewRule[] {
  return [...readGoals(projectRoot).values()]
    .filter((goal) => goal.approved !== undefined)
    .flatMap((goal) => {
      const isMet = existsSync(join(projectRoot, goalRecordPath(goal.name)));
      return (goal.rules ?? []).filter((rule) => rule.lasts || !isMet);
    });
}
