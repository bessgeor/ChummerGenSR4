import { selectionEvents } from "../inventory/coverage-manifest.js";
import type {
  CoverageManifest,
  ExerciseProof,
  ManifestInteraction,
} from "../inventory/coverage-manifest-document.js";
import { isProvable } from "../inventory/reach.js";
import type {
  InventoryClass,
  InventoryInteraction,
  SourceInventory,
} from "../inventory/source-inventory-document.js";
import { Exceptions, type CoverageGoal } from "./coverage-goal.js";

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
  readonly goal: Pick<CoverageGoal, "exceptions">;
};

type OutOfReach = {
  readonly reason: string;
  readonly count: number;
  readonly items: string[];
};

type Counted = {
  readonly total: number;
  readonly uncovered: readonly string[];
  /** Of the uncovered, those that no case can cover yet, by what the harness lacks for them. */
  readonly outOfReach: readonly OutOfReach[];
};

export type ScreenCoverage = {
  readonly controls: Counted;
  readonly actions: Counted;
  readonly messages: Counted;
  readonly tooltips: Counted;
  readonly exceptions: {
    readonly controls: Exceptions;
    readonly actions: Exceptions;
    readonly tooltips: Exceptions;
  };
};

/** Why no case can do an action. */
const cannotDo = "a case cannot do it:";

const noWindow = "It has no window of its own that a capture could show, such as a menu item.";

const noHover = "A case cannot rest the mouse on a control, so no capture shows a tooltip.";

/** Why no case covers a message yet. */
const unseen = {
  text: "The source does not say its text, so a capture cannot prove it.",
  action: "A case cannot do any action that shows it.",
} as const;

/** The events of a form or a row that its window raised by the time a capture shows it. */
const shownEvents: ReadonlySet<string> = new Set(["Load", "Shown", "Activated"]);

/** What one measure counts while its items are gone through. */
class Tally {
  private total = 0;
  private readonly uncovered: string[] = [];
  private readonly reasons = new Map<string, string[]>();

  /** Counts an item; `blocker` says why no case can cover it yet, or is null when one can. */
  add(name: string, covered: boolean, blocker: string | null): void {
    this.total++;
    if (covered) return;
    this.uncovered.push(name);
    if (blocker === null) return;
    const items = this.reasons.get(blocker) ?? [];
    items.push(name);
    this.reasons.set(blocker, items);
  }

  counted(): Counted {
    const outOfReach = [...this.reasons]
      .map(([reason, items]) => ({ reason, count: items.length, items }))
      .sort((left, right) => right.count - left.count || (left.reason < right.reason ? -1 : 1));
    return { total: this.total, uncovered: this.uncovered, outOfReach };
  }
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

/** Why no case can do the action yet, or null when one can. */
function blockerOf(
  item: InventoryClass,
  source: InventoryInteraction,
  interaction: ManifestInteraction,
): string | null {
  if (interaction.status === "deferred") return interaction.reason;
  if (interaction.status === "exercised") return null;
  if (isSelection(item, source) || isProvable(item, source)) return null;
  return `${cannotDo} ${interaction.event}`;
}

type Message = { readonly name: string; readonly text: boolean; shown: boolean; reached: boolean };

/**
 * What the thread's captures compare of the app's windows: everything but what the goal names as an
 * exception, also what no case can reach yet. A control counts once a capture that shows it matched
 * the original's. An action counts once a case did it and the next capture of the case matched, since
 * only that compares what it did; the loading and showing of a window once a capture that shows it
 * matched; a message, each text once, when a capture that shows it matched.
 */
export function screenCoverage(input: ScreenCoverageInput): ScreenCoverage {
  const { inventory, manifest, compared, goal } = input;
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

  const exceptions = {
    controls: new Exceptions(goal, "controls"),
    actions: new Exceptions(goal, "actions"),
    tooltips: new Exceptions(goal, "tooltips"),
  };

  const controls = new Tally();
  /** The classes a matching capture shows. */
  const shownClasses = new Set<string>();
  for (const control of manifest.controls) {
    const seen =
      control.status === "observed" &&
      control.seenIn.some((item) => matches(item.case, item.capture));
    if (seen) shownClasses.add(control.class);
    if (exceptions.controls.take(control.id)) continue;
    const blocker =
      control.status === "deferred"
        ? control.reason
        : control.status === "windowless"
          ? noWindow
          : null;
    controls.add(control.id, seen, blocker);
  }

  const actions = new Tally();
  const texts = new Map<string, Message>();
  const classes = new Map(inventory.classes.map((item) => [item.name, item]));
  for (const interaction of manifest.interactions) {
    if (exceptions.actions.take(interaction.id)) continue;
    const item = classes.get(interaction.class)!;
    const source = item.interactions.find((entry) => entry.id === interaction.id)!;
    const blocker = blockerOf(item, source, interaction);
    const covered =
      interaction.status === "exercised"
        ? interaction.proofs.some(isCompared)
        : interaction.target === null &&
          shownEvents.has(interaction.event) &&
          shownClasses.has(item.name);
    actions.add(interaction.id, covered, blocker);
    for (const prompt of source.prompts) {
      const name = prompt.text ?? prompt.id;
      const message = texts.get(name) ?? {
        name,
        text: prompt.text !== null,
        shown: false,
        reached: false,
      };
      texts.set(name, message);
      message.reached ||= blocker === null;
    }
    if (interaction.status === "deferred") continue;
    for (const prompt of interaction.prompts) {
      if (prompt.status !== "proved") continue;
      const message = texts.get(prompt.text ?? prompt.id)!;
      message.shown ||= prompt.proofs.some((proof) => matches(proof.case, proof.capture));
    }
  }
  const messages = new Tally();
  for (const { name, text, shown, reached } of texts.values())
    messages.add(name, shown, !text ? unseen.text : reached ? null : unseen.action);

  const tooltips = new Tally();
  for (const item of inventory.classes) {
    for (const tooltip of item.tooltips ?? []) {
      const name = `${item.name}.${tooltip}`;
      if (!exceptions.tooltips.take(name)) tooltips.add(name, false, noHover);
    }
  }
  return {
    controls: controls.counted(),
    actions: actions.counted(),
    messages: messages.counted(),
    tooltips: tooltips.counted(),
    exceptions,
  };
}
