import { researchDimensions, type ResearchDimension } from "../goal/intent-schemas.js";

/** The questions of an intent that research has to answer, as GSD Path finds them. */
export const researchQuestions = (intent: string): string[] =>
  [...intent.matchAll(/^\s*- \[RESEARCH\] (.+?)\s*$/gm)].map((match) => match[1]!);

/** A code span around any text: its fence is longer than every run of backticks inside. */
function span(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence} ${text} ${fence}`;
}

const tagged = (question: string) => `[RESEARCH] ${question}`;

/** GSD Path's `RESEARCH.md`: which dimensions answer which question, and which have no work. */
export function researchHandoff(
  questions: readonly string[],
  dimensions: readonly (readonly ResearchDimension[])[],
): string {
  const rows = researchDimensions.map((name) => {
    const count = dimensions.filter((item) => item.includes(name)).length;
    return count === 0
      ? `- \`${name}\` — skipped → none — no open question`
      : `- \`${name}\` — dispatched → \`.project/research/evidence-${name}.md\` — ` +
          `${count} open ${count === 1 ? "question" : "questions"}`;
  });
  const asked = questions.map((question, index) => {
    const answering = [...new Set(dimensions[index]!)].map((name) => `\`${name}\``).join(", ");
    return `- ${span(tagged(question))} → ${answering}`;
  });
  return [
    "# Research Handoff",
    "",
    "Phase: research",
    "Status: complete",
    "Intent: `.project/intent/INTENT.md`",
    "",
    "## Dispatch",
    "",
    ...rows,
    "",
    "## Question assignments",
    "",
    ...(asked.length === 0 ? ["- none"] : asked),
    "",
  ].join("\n");
}

/** The questions of each dimension, from a handoff that `researchHandoff` wrote. */
export function assignments(handoff: string): Record<ResearchDimension, string[]> {
  const found: Record<ResearchDimension, string[]> = {
    domain: [],
    stack: [],
    pitfalls: [],
    similar: [],
  };
  for (const [, , text, names] of handoff.matchAll(/^- (`+) \[RESEARCH\] (.+?) \1 → (.+?)\r?$/gm))
    for (const name of researchDimensions)
      if (names!.includes(`\`${name}\``)) found[name].push(text!);
  return found;
}
