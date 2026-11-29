import { isWindowless } from "./tree-matching.js";
import type { InventoryClass, InventoryControl, InventoryInteraction, SourceInventory } from "./source-inventory-document.js";

/** The events of a tab control that a `selectTab` raises. */
const tabEvents: ReadonlySet<string> = new Set(["SelectedIndexChanged", "Selected", "Selecting", "Deselecting", "Deselected"]);

/** The events the case file's acting actions raise, by the WinForms type of the control they act on. */
const eventsByType: Readonly<Record<string, readonly string[]>> = {
  Button: ["Click"],
  CheckBox: ["Click", "CheckedChanged"],
  RadioButton: ["Click", "CheckedChanged"],
  TextBox: ["TextChanged"],
  MaskedTextBox: ["TextChanged"],
  RichTextBox: ["TextChanged"],
  NumericUpDown: ["TextChanged", "ValueChanged"],
  ComboBox: ["TextChanged", "SelectedIndexChanged", "SelectedValueChanged"],
  ListBox: ["SelectedIndexChanged", "SelectedValueChanged"],
  ListView: ["SelectedIndexChanged"],
  TreeView: ["AfterSelect"],
  TabControl: [...tabEvents],
};

/** The context menus a control can open: its designer menu and, for a tree view, the menus its class's code gives its nodes. */
export function menusOf(control: InventoryControl): string[] {
  return [...new Set([...(control.contextMenu === null ? [] : [control.contextMenu]), ...control.nodeMenus])];
}

/** The context menus a control of the class can open. */
function openableMenus(item: InventoryClass): ReadonlySet<string> {
  return new Set(item.controls.flatMap(menusOf));
}

/** A WinForms text as UI Automation names it: `&` marks an accelerator and `&&` is a literal ampersand. */
export function withoutAccelerators(text: string): string {
  return text.replace(/&(&?)/g, "$1");
}

/**
 * Whether an action of the case file can raise a binding: its control is a window and its event is one an action raises
 * on the control's WinForms type, or it is the `Opening` of a context menu a control of its class opens, or the `Click`
 * of an item of such a menu.
 */
export function isProvable(item: InventoryClass, interaction: InventoryInteraction): boolean {
  if (interaction.target === null || interaction.member !== null) return false;
  const control: InventoryControl | undefined = item.controls.find((entry) => entry.name === interaction.target);
  if (control === undefined) return false;
  if (!isWindowless(control.type) && eventsByType[control.formsType]?.includes(interaction.event) === true) return true;
  const menus = openableMenus(item);
  if (control.formsType === "ContextMenuStrip") return interaction.event === "Opening" && menus.has(control.name);
  return interaction.event === "Click" && control.parent !== null && menus.has(control.parent);
}

/**
 * The classes and bindings the scope's deferrals do not settle: the deferred classes that a provable binding without an
 * effect of an active or reachable class opens, each with those bindings, and the unsafe bindings of the active and
 * reachable classes with their reason.
 */
export type ReachAnalysis = {
  /** A reachable class and the IDs of the bindings that open it, sorted. */
  readonly reachable: ReadonlyMap<string, readonly string[]>;
  /** A binding ID and its reason: `unsafe: <effects>` or `unsafe: opens <classes>`. */
  readonly unsafe: ReadonlyMap<string, string>;
};

function ordinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Bindings that an event deferral does not already defer. */
function liveBindings(item: InventoryClass, deferredEvents: Readonly<Record<string, string>>): InventoryInteraction[] {
  return item.interactions.filter((interaction) => deferredEvents[interaction.event] === undefined);
}

/**
 * Starts from the active classes and adds, until nothing changes, each deferred class that a provable binding without an
 * effect of a class reached so far opens; then a binding of those classes with an effect, or one that opens a deferred
 * class that stayed unreached, is unsafe.
 */
export function analyzeReach(
  inventory: SourceInventory,
  classes: Readonly<Record<string, { readonly scope: "active" | "deferred" }>>,
  deferredEvents: Readonly<Record<string, string>>,
): ReachAnalysis {
  const deferred = (name: string) => classes[name]?.scope === "deferred";
  const byName = new Map(inventory.classes.map((item) => [item.name, item]));
  const counted = new Set(inventory.classes.filter((item) => classes[item.name]?.scope === "active").map((item) => item.name));
  const reachable = new Map<string, string[]>();
  const opening = (item: InventoryClass) => liveBindings(item, deferredEvents).filter((interaction) => interaction.effects.length === 0 && isProvable(item, interaction));
  for (let changed = true; changed;) {
    changed = false;
    for (const name of [...counted]) {
      for (const interaction of opening(byName.get(name)!)) {
        for (const opened of interaction.opens) {
          if (!deferred(opened) || reachable.has(opened) || !byName.has(opened)) continue;
          reachable.set(opened, []);
          counted.add(opened);
          changed = true;
        }
      }
    }
  }
  const unsafe = new Map<string, string>();
  for (const name of [...counted].sort(ordinal)) {
    const item = byName.get(name)!;
    for (const interaction of opening(item)) {
      for (const opened of interaction.opens) if (opened !== name) reachable.get(opened)?.push(interaction.id);
    }
    for (const interaction of liveBindings(item, deferredEvents)) {
      const closed = interaction.opens.filter((opened) => deferred(opened) && !reachable.has(opened));
      if (interaction.effects.length > 0) unsafe.set(interaction.id, `unsafe: ${interaction.effects.join(", ")}`);
      else if (closed.length > 0) unsafe.set(interaction.id, `unsafe: opens ${closed.join(", ")}`);
    }
  }
  for (const entries of reachable.values()) entries.sort(ordinal);
  return { reachable, unsafe };
}
