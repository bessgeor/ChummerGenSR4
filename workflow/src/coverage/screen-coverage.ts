import { countedPrompts } from "../discovery/targets.js";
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
import { Exceptions } from "./coverage-goal.js";
import type { CoverageMeasure } from "./coverage-measure.js";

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
  readonly goal: Pick<CoverageMeasure, "exceptions">;
};

type OutOfReach = {
  readonly reason: string;
  readonly count: number;
  readonly items: string[];
};

type Counted = {
  readonly total: number;
  /** Each covered item with a case that covers it. */
  readonly coveredBy: ReadonlyMap<string, string>;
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
    /** The messages that only left out actions show. */
    readonly messages: Pick<Exceptions, "found">;
    readonly tooltips: Exceptions;
  };
};

/** Why no case can do an action. */
const cannotDo = "a case cannot do it:";

const noWindow = "It has no window of its own that a capture could show, such as a menu item.";

/** Why no case covers a context menu, or an item of one, that no capture of a shown menu can tell. */
const untoldMenu =
  "A capture of a shown context menu cannot tell it: no control lists its menu, " +
  "it cannot be told from another menu that opens on the same control, " +
  "or another item of its menu has its text.";

/** The controls of a class that are a context menu whose window's name the inventory records, or a menu item right in one. */
function menuParts(item: InventoryClass): ReadonlySet<string> {
  const menus = new Set(
    item.controls.flatMap((control) =>
      control.formsType === "ContextMenuStrip" && control.windowName !== undefined ? [control.name] : [],
    ),
  );
  const parts = item.controls.filter(
    (control) =>
      menus.has(control.name) ||
      (control.formsType === "ToolStripMenuItem" && control.parent !== null && menus.has(control.parent)),
  );
  return new Set(parts.map((control) => control.name));
}

/** Why no case covers a message yet, from the least to the most that a case can do for it. */
const unseen = [
  "The source does not say its text, so a capture cannot prove it.",
  "A case cannot do any action that shows it.",
  "The source does not say for sure which action shows it, so the discovery does not aim at it.",
  "The discovery does not aim at it, since its action counts as done without it.",
] as const;

/** How near a case is to a message of the action: an index of `unseen`, its length when it can show it. */
function nearnessOf(
  item: InventoryClass,
  source: InventoryInteraction,
  blocker: string | null,
): (prompt: InventoryInteraction["prompts"][number]) => number {
  const aimed = isSelection(item, source) ? [] : countedPrompts(source.prompts);
  return (prompt) => {
    if (prompt.text === null) return 0;
    if (blocker !== null) return 1;
    if (prompt.ambiguous) return 2;
    return aimed.includes(prompt) ? unseen.length : 3;
  };
}

/** The events of a form or a row that its window raised by the time a capture shows it. */
const shownEvents: ReadonlySet<string> = new Set(["Load", "Shown", "Activated"]);

/** What one measure counts while its items are gone through. */
class Tally {
  private total = 0;
  private readonly coveredBy = new Map<string, string>();
  private readonly uncovered: string[] = [];
  private readonly reasons = new Map<string, string[]>();

  /** Counts an item and the case that covers it; `blocker` says why none can yet, or is null. */
  add(name: string, by: string | undefined, blocker: string | null): void {
    this.total++;
    if (by !== undefined) {
      this.coveredBy.set(name, by);
      return;
    }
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
    const { total, coveredBy, uncovered } = this;
    return { total, coveredBy, uncovered, outOfReach };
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

type Message = { shownBy: string | undefined; nearness: number };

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
  // A menu or item that can be told is no windowless one in the manifest; these stayed so.
  const menuControls = new Set(
    inventory.classes.flatMap((item) => [...menuParts(item)].map((name) => `${item.name}.${name}`)),
  );
  /** The classes a matching capture shows, with its case. */
  const shownClasses = new Map<string, string>();
  for (const control of manifest.controls) {
    const seen =
      control.status === "observed"
        ? control.seenIn.find((item) => matches(item.case, item.capture))?.case
        : undefined;
    if (seen !== undefined) shownClasses.set(control.class, seen);
    if (exceptions.controls.take(control.id) !== null) continue;
    const blocker =
      control.status === "deferred"
        ? control.reason
        : control.status === "windowless"
          ? menuControls.has(control.id)
            ? untoldMenu
            : noWindow
          : null;
    controls.add(control.id, seen, blocker);
  }

  const actions = new Tally();
  const texts = new Map<string, Message>();
  const leftOut = new Map<string, string>();
  const classes = new Map(inventory.classes.map((item) => [item.name, item]));
  for (const interaction of manifest.interactions) {
    const item = classes.get(interaction.class)!;
    const source = item.interactions.find((entry) => entry.id === interaction.id)!;
    const exception = exceptions.actions.take(interaction.id);
    if (exception !== null) {
      for (const prompt of source.prompts) leftOut.set(prompt.text ?? prompt.id, exception);
      continue;
    }
    const blocker = blockerOf(item, source, interaction);
    const covered =
      interaction.status === "exercised"
        ? interaction.proofs.find(isCompared)?.case
        : interaction.target === null && shownEvents.has(interaction.event)
          ? shownClasses.get(item.name)
          : undefined;
    actions.add(interaction.id, covered, blocker);
    const nearness = nearnessOf(item, source, blocker);
    for (const prompt of source.prompts) {
      const name = prompt.text ?? prompt.id;
      const message = texts.get(name) ?? { shownBy: undefined, nearness: 0 };
      texts.set(name, message);
      message.nearness = Math.max(message.nearness, nearness(prompt));
    }
    if (interaction.status === "deferred") continue;
    for (const prompt of interaction.prompts) {
      if (prompt.status !== "proved") continue;
      const message = texts.get(prompt.text ?? prompt.id)!;
      message.shownBy ??= prompt.proofs.find((proof) => matches(proof.case, proof.capture))?.case;
    }
  }
  const messages = new Tally();
  for (const [name, { shownBy, nearness }] of texts)
    messages.add(name, shownBy, unseen[nearness] ?? null);
  const silent = new Map<string, string[]>();
  for (const [name, reason] of leftOut)
    if (!texts.has(name)) silent.set(reason, [...(silent.get(reason) ?? []), name]);

  const tooltips = new Tally();
  const hovered = new Map((manifest.tooltips ?? []).map((tooltip) => [tooltip.name, tooltip]));
  // A class that stays deferred keeps its tooltips out of reach, as its controls are.
  const deferred = new Map(manifest.controls.flatMap((control) => (control.status === "deferred" ? [[control.class, control.reason] as const] : [])));
  for (const item of inventory.classes) {
    // Written before tooltips were read: they stay uncovered until a new thread lists them.
    if (item.tooltips === undefined) tooltips.add(`${item.name}: not listed`, undefined, null);
    for (const tooltip of item.tooltips ?? []) {
      const name = `${item.name}.${tooltip}`;
      if (exceptions.tooltips.take(name) !== null) continue;
      const found = hovered.get(name);
      const by = found?.status === "shown" ? found.proofs.find(isCompared)?.case : undefined;
      tooltips.add(name, by, deferred.get(item.name) ?? null);
    }
  }
  return {
    controls: controls.counted(),
    actions: actions.counted(),
    messages: messages.counted(),
    tooltips: tooltips.counted(),
    exceptions: { ...exceptions, messages: { found: silent } },
  };
}

/** Everything of the windows that the goal counts, whether a case reaches it or not. */
export function screenItems(
  inventory: SourceInventory,
  manifest: CoverageManifest,
  goal: Pick<CoverageMeasure, "exceptions">,
): Readonly<Record<"controls" | "actions" | "messages" | "tooltips", readonly string[]>> {
  const all = screenCoverage({ inventory, manifest, compared: new Map(), goal });
  return {
    controls: all.controls.uncovered,
    actions: all.actions.uncovered,
    messages: all.messages.uncovered,
    tooltips: all.tooltips.uncovered,
  };
}
