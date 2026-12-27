import { z } from "zod";

const place = z
  .string()
  .regex(/^(?!.*(?:^|\/)\.\.?(?:\/|$))[^/\\:][^\\:]*$/, "a path in the repository");

/** One thing that must be true of a change, for a reviewer to judge since no program can. */
export const ReviewRuleSchema = z.strictObject({
  says: z.string().min(1),
  /** The folders, with / at their end, and files it is about, from the repository's root. */
  files: z.array(place).min(1),
  /** Whether it stays once its goal is met. */
  lasts: z.boolean(),
});
export type ReviewRule = z.infer<typeof ReviewRuleSchema>;

const covers = (named: string, path: string) =>
  named.endsWith("/") ? path.startsWith(named) : path === named;

/** The rules about at least one of the files of a change. */
export function rulesOfFiles(
  rules: readonly ReviewRule[],
  files: readonly string[],
): readonly ReviewRule[] {
  return rules.filter((rule) =>
    rule.files.some((named) => files.some((file) => covers(named, file))),
  );
}

/** The rules a change may come under whose author works in `folders`, each with / at its end. */
export function rulesOfFolders(
  rules: readonly ReviewRule[],
  folders: readonly string[],
): readonly ReviewRule[] {
  return rules.filter((rule) =>
    rule.files.some((named) =>
      folders.some((folder) => named.startsWith(folder) || covers(named, folder)),
    ),
  );
}

const listed = (rules: readonly ReviewRule[]) =>
  rules.map((rule) => `- For ${rule.files.join(", ")}: ${rule.says}`);

/** What a reviewer's prompt says of the rules of a change; nothing without one. */
export function reviewerRules(rules: readonly ReviewRule[]): string[] {
  if (rules.length === 0) return [];
  return [
    "",
    "The goals of this repository also ask the following of the files this change touches. Ask " +
      "for a revision when it breaks one:",
    ...listed(rules),
  ];
}

/** What the prompt of a change's author says of the rules its reviewer gets. */
export function authorRules(rules: readonly ReviewRule[]): string[] {
  if (rules.length === 0) return [];
  return [
    "",
    "The goals of this repository also ask the following of a change that touches these files, " +
      "and a reviewer checks it:",
    ...listed(rules),
  ];
}
