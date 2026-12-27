/** What one step of a round found against the change. */
export type Finding = { readonly source: string; readonly text: string };

/** What did not pass and was not shown to pass since. */
export type OpenFindings = {
  readonly latest: Finding;
  /** What the steps refused, the last of each; it stays open while later rounds end before that step. */
  readonly refused: readonly Finding[];
};

/** How a loop keeps findings open whose developer remembers nothing of the rounds before. */
export type FindingRules = {
  /** The steps a round passes, in this order: one that refuses the change shows that those before it passed. */
  readonly steps: readonly string[];
  /** Steps that check several things: one may stop before what it refused last time, so its last two stay open. */
  readonly severalParts: readonly string[];
  /** What every round has to answer, for the program cannot tell whether one did. */
  readonly standing: readonly string[];
};

/** Adds what ended a round; the end of something that is no step says nothing about the steps. */
export function withFinding(
  { steps, severalParts }: FindingRules,
  before: OpenFindings | undefined,
  { source, text }: Finding,
): OpenFindings {
  const latest = { source, text };
  const refused = before?.refused ?? [];
  if (!steps.includes(source)) return { latest, refused };
  const passed = steps.slice(0, steps.indexOf(source));
  const others = refused.filter((item) => item.source !== source && !passed.includes(item.source));
  const own = refused.filter((item) => item.source === source && item.text !== text);
  const kept = severalParts.includes(source) ? own.slice(-1) : [];
  return { latest, refused: [...others, ...kept, latest] };
}

/** One text of a finding and all else that is open. */
export function joined(first: Finding, others: readonly string[]): Finding {
  const also = others.map((other) => `ALSO, unless you answered it since: ${other}`);
  return { source: first.source, text: [first.text, ...also].join("\n\n") };
}

/** Everything the rounds left open, the latest first and each finding cut to `length`. */
export function allOpen(
  { steps }: Pick<FindingRules, "steps">,
  { latest, refused }: OpenFindings,
  standing: readonly string[] = [],
  length = Infinity,
): Finding {
  const isLatest = (item: Finding) => item.source === latest.source && item.text === latest.text;
  const earlier = steps
    .flatMap((step) => refused.filter((item) => item.source === step && !isLatest(item)))
    .map((item) => `${item.source}, in an earlier round:\n${item.text.slice(0, length)}`);
  const first = { source: latest.source, text: latest.text.slice(0, length) };
  return joined(first, [...standing, ...earlier]);
}
