// The shape of the costs, shared with the dashboard's page: types only.

/** The jobs of one name, such as a job kind or a goal, and what they cost together. */
export type CostGroup = {
  readonly name: string;
  readonly jobs: number;
  /** How many pieces the jobs make: the jobs themselves, or the blocks they belong to. */
  readonly pieces: number;
  readonly usd: number;
  /** The cost of the middle piece; null when no piece has a known cost. */
  readonly medianUsd: number | null;
  /** The jobs whose cost is not known, which the sums leave out. */
  readonly unknown: number;
};

export type CostReport = {
  readonly total: CostGroup;
  /** How much of the total was worked out from tokens, not reported by a provider. */
  readonly computedUsd: number;
  readonly byJob: readonly CostGroup[];
  readonly byBlock: readonly CostGroup[];
  readonly byGoal: readonly CostGroup[];
};
