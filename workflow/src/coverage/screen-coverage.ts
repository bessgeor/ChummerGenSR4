import { countedPrompts } from "../discovery/targets.js";
import { selectionEvents } from "../inventory/coverage-manifest.js";
import type { CoverageManifest, ExerciseProof } from "../inventory/coverage-manifest-document.js";
import { isProvable } from "../inventory/reach.js";
import type {
  InventoryClass,
  InventoryInteraction,
  SourceInventory,
} from "../inventory/source-inventory-document.js";

/** One capture of a case: where it stands among the case's actions, and whether it matched. */
export type ComparedCapture = {
  readonly capture: string;
  readonly actionIndex: number;
  readonly matches: boolean;
};

export type ScreenCoverageInput = {
  readonly inventory: SourceInventory;
  readonly manifest: CoverageManifest;
  /** The captures of each case, compared with the original app. */
  readonly compared: ReadonlyMap<string, readonly ComparedCapture[]>;
};

type Counted = { readonly total: number; readonly uncovered: readonly string[] };

export type ScreenCoverage = {
  readonly controls: Counted;
  readonly actions: Counted;
  readonly messages: Counted;
  readonly notCounted: {
    readonly controls: readonly { readonly reason: string; readonly count: number }[];
    readonly actions: readonly { readonly reason: string; readonly count: number }[];
    readonly messages: readonly { readonly reason: string; readonly count: number }[];
  };
};

/** Why no case can do an action. */
const outOfReach = "a case cannot do it:";

const noWindow = "It has no window of its own that a capture could show, such as a menu item.";

/** Why a message is not asked for. */
const unasked = {
  text: "The source does not say its text.",
  ambiguous: "The code found for it may belong to another class.",
  single: "It is the only message of its action, which counts without it.",
  dialog: "Its action also opens a dialog, and the message may come only after it.",
} as const;

function counts(reasons: readonly string[]): { reason: string; count: number }[] {
  const found = new Map<string, number>();
  for (const reason of reasons) found.set(reason, (found.get(reason) ?? 0) + 1);
  return [...found]
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => right.count - left.count || (left.reason < right.reason ? -1 : 1));
}

function isSelection(item: InventoryClass, interaction: InventoryInteraction): boolean {
  const control = item.controls.find((entry) => entry.name === interaction.target);
  return (
    interaction.member === null &&
    control !== undefined &&
    control.formsType === "TabControl" &&
    selectionEvents.has(interaction.event)
  );
}

/**
 * What the thread's captures compare of the app's windows. A control counts once a capture that
 * shows it matched the original's. An action counts once a case did it and the next capture of the
 * case matched, since only that compares what it did; a message once the capture that shows it
 * matched.
 */
export function screenCoverage(input: ScreenCoverageInput): ScreenCoverage {
  const { inventory, manifest, compared } = input;
  const matches = (name: string, capture: string) =>
    compared.get(name)?.some((item) => item.capture === capture && item.matches) === true;
  // The first capture after an action is the one that shows what it did, alone or with the actions
  // between them; a later one that matches says nothing when that one differs.
  const next = (name: string, after: number) =>
    (compared.get(name) ?? [])
      .filter((item) => item.actionIndex > after)
      .sort((left, right) => left.actionIndex - right.actionIndex)[0];
  const isCompared = (proof: ExerciseProof) =>
    "actionIndex" in proof
      ? next(proof.case, proof.actionIndex)?.matches === true
      : matches(proof.case, proof.to);

  const controls = { total: 0, uncovered: [] as string[] };
  const leftOut: string[] = [];
  for (const control of manifest.controls) {
    if (control.status === "deferred") leftOut.push(control.reason);
    if (control.status === "windowless") leftOut.push(noWindow);
    if (control.status === "deferred" || control.status === "windowless") continue;
    controls.total++;
    const seen =
      control.status === "observed" &&
      control.seenIn.some((item) => matches(item.case, item.capture));
    if (!seen) controls.uncovered.push(control.id);
  }

  const actions = { total: 0, uncovered: [] as string[] };
  const messages = { total: 0, uncovered: [] as string[] };
  const impossible: string[] = [];
  const unaskedMessages: string[] = [];
  const classes = new Map(inventory.classes.map((item) => [item.name, item]));
  for (const interaction of manifest.interactions) {
    if (interaction.status === "deferred") {
      impossible.push(interaction.reason);
      continue;
    }
    const item = classes.get(interaction.class)!;
    const source = item.interactions.find((entry) => entry.id === interaction.id)!;
    const selection = isSelection(item, source);
    if (interaction.status === "unexercised" && !selection && !isProvable(item, source)) {
      impossible.push(`${outOfReach} ${interaction.event}`);
      continue;
    }
    actions.total++;
    if (interaction.status !== "exercised" || !interaction.proofs.some(isCompared))
      actions.uncovered.push(interaction.id);
    if (selection) continue;
    const asked = countedPrompts(interaction.prompts);
    for (const prompt of interaction.prompts) {
      const shown =
        prompt.status === "proved" &&
        prompt.proofs.some((proof) => matches(proof.case, proof.capture));
      const why =
        prompt.text === null
          ? unasked.text
          : prompt.ambiguous
            ? unasked.ambiguous
            : !asked.includes(prompt)
              ? unasked.single
              : source.opens.length > 0 && !shown
                ? unasked.dialog
                : null;
      if (why !== null) {
        unaskedMessages.push(why);
        continue;
      }
      messages.total++;
      if (!shown) messages.uncovered.push(`${interaction.id}: ${prompt.text}`);
    }
  }
  return {
    controls,
    actions,
    messages,
    notCounted: {
      controls: counts(leftOut),
      actions: counts(impossible),
      messages: counts(unaskedMessages),
    },
  };
}
