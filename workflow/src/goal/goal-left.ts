import { z } from "zod";

const renamed = { usesBefore: "leftBefore", usesAfter: "leftAfter" } as const;

/**
 * Reads a document that says how much of a goal's measure was left before and after a step or a
 * thread, also one stored when the only measure was the forbidden uses of a library.
 */
export function readsOldWords<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess((value) => {
    if (typeof value !== "object" || value === null || !("usesBefore" in value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [renamed[key as keyof typeof renamed] ?? key, item]),
    );
  }, schema);
}
