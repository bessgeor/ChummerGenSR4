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

/**
 * The inventory's name of the tooltip a `hover` on a control shows: the control's, or for a tree view, on whose selected node
 * the pointer rests, `<tree>.nodes`.
 */
export function hoveredTooltip(control: Pick<InventoryControl, "name" | "formsType">): string {
  return control.formsType === "TreeView" ? `${control.name}.nodes` : control.name;
}

/** A WinForms text as UI Automation names it: `&` marks an accelerator and `&&` is a literal ampersand. */
export function withoutAccelerators(text: string): string {
  return text.replace(/&(&?)/g, "$1");
}

/**
 * The item a `contextMenu` on a control proves with a text (without accelerators), and the item's menu. The action
 * opens one of the control's menus and its record does not say which, so a text names an item only when no other item
 * of those menus has it.
 */
export function menuItemsByText(item: InventoryClass, control: InventoryControl): ReadonlyMap<string, { readonly menu: string; readonly item: string }> {
  const menus = new Set(menusOf(control));
  const named = new Map<string, { readonly menu: string; readonly item: string } | null>();
  for (const entry of item.controls) {
    if (entry.parent === null || !menus.has(entry.parent) || entry.text === null) continue;
    const text = withoutAccelerators(entry.text);
    named.set(text, named.has(text) ? null : { menu: entry.parent, item: entry.name });
  }
  return new Map([...named].flatMap(([text, found]) => (found === null ? [] : [[text, found] as const])));
}

/** The texts of a menu's own items as UI Automation names them. */
function itemTexts(item: InventoryClass, menu: string): string[] {
  return item.controls.flatMap((control) => (control.parent === menu && control.text !== null ? [withoutAccelerators(control.text)] : []));
}

/**
 * The name a menu's window answers with, empty when it answers with none; undefined when the inventory has neither, which
 * identifies nothing.
 */
function windowNameOf(item: InventoryClass, menu: string): string | undefined {
  return item.controls.find((control) => control.name === menu)?.windowName;
}

/** Item names as one value, whatever their order. */
function listed(names: readonly string[]): string {
  return JSON.stringify([...names].sort());
}

/**
 * The menu a control opened, from what a tree shows of it: the automation ID of the menu's window and the names of its
 * items. A window with a name narrows the control's menus to those of that name: one is the menu, among several the one
 * that holds every shown item. A window without a name narrows nothing, so there the shown items must be all and only
 * those of one menu; for a tree view no other menu of the class without a name may have the same, as code outside the
 * class's file can give a node a menu the inventory does not list. Null when it cannot be told.
 */
export function openedMenu(item: InventoryClass, control: InventoryControl, windowName: string, shown: readonly string[]): string | null {
  const own = menusOf(control);
  let fitting: string[];
  if (windowName === "") {
    const rivals = control.formsType === "TreeView"
      ? item.controls.filter((entry) => entry.formsType === "ContextMenuStrip").map((entry) => entry.name)
      : own;
    const wanted = listed(shown);
    fitting = rivals.filter((menu) => (windowNameOf(item, menu) ?? "") === "" && listed(itemTexts(item, menu)) === wanted);
  } else {
    fitting = own.filter((menu) => windowNameOf(item, menu) === windowName);
    if (fitting.length > 1) {
      fitting = fitting.filter((menu) => {
        const texts = new Set(itemTexts(item, menu));
        return shown.every((name) => texts.has(name));
      });
    }
  }
  const [menu] = fitting;
  return fitting.length === 1 && own.includes(menu!) && windowNameOf(item, menu!) === windowName ? menu! : null;
}

/** The controls that open a menu and on which what a tree shows of it, all of its items, tells it. */
export function tellingControls(item: InventoryClass, menu: string): InventoryControl[] {
  const name = windowNameOf(item, menu);
  if (name === undefined) return [];
  const texts = itemTexts(item, menu);
  return item.controls.filter((control) => menusOf(control).includes(menu) && openedMenu(item, control, name, texts) === menu);
}

const toldByClass = new WeakMap<InventoryClass, ReadonlyMap<string, ReadonlyMap<string, string>>>();

/**
 * The menus of a class that a capture of a shown menu can tell, each with its top-level items that it can tell too: those
 * whose text no other item of the menu has, by that text. Computed once per class.
 */
export function toldMenus(item: InventoryClass): ReadonlyMap<string, ReadonlyMap<string, string>> {
  let found = toldByClass.get(item);
  if (found === undefined) {
    const menus = [...new Set(item.controls.flatMap((control) => menusOf(control)))].filter((menu) => tellingControls(item, menu).length > 0);
    found = new Map(menus.map((menu) => {
      const texts = itemTexts(item, menu);
      const items = item.controls.flatMap((control): [string, string][] => {
        if (control.parent !== menu || control.text === null) return [];
        const text = withoutAccelerators(control.text);
        return text !== "" && texts.filter((other) => other === text).length === 1 ? [[text, control.name]] : [];
      });
      return [menu, new Map(items)] as const;
    }));
    toldByClass.set(item, found);
  }
  return found;
}

/** The menus and menu items of a class that a `contextMenu` on some control of it proves, computed once per class. */
const provableByMenu = new WeakMap<InventoryClass, { readonly menus: ReadonlySet<string>; readonly items: ReadonlySet<string> }>();

function menuProofs(item: InventoryClass): { readonly menus: ReadonlySet<string>; readonly items: ReadonlySet<string> } {
  let found = provableByMenu.get(item);
  if (found === undefined) {
    const named = item.controls.flatMap((control) => (menusOf(control).length === 0 ? [] : [...menuItemsByText(item, control).values()]));
    found = { menus: new Set(named.map((entry) => entry.menu)), items: new Set(named.map((entry) => entry.item)) };
    provableByMenu.set(item, found);
  }
  return found;
}

/**
 * Whether an action of the case file can prove a binding: its control is a window and its event is one an action raises
 * on the control's WinForms type, or it is the `Click` of a menu item that a `contextMenu` on a control of its class
 * names (see `menuItemsByText`), or the `Opening` of a menu with such an item or that a capture can tell (see
 * `toldMenus`). Only a `setValue` proves a combo box's `TextChanged`, and a combo box with the `DropDownStyle`
 * `DropDownList` does not take it.
 */
export function isProvable(item: InventoryClass, interaction: InventoryInteraction): boolean {
  if (interaction.target === null || interaction.member !== null) return false;
  const control: InventoryControl | undefined = item.controls.find((entry) => entry.name === interaction.target);
  if (control === undefined) return false;
  const listText = control.formsType === "ComboBox" && control.dropDownStyle === "DropDownList" && interaction.event === "TextChanged";
  if (!listText && !isWindowless(control.type) && eventsByType[control.formsType]?.includes(interaction.event) === true) return true;
  if (control.formsType === "ContextMenuStrip") {
    return interaction.event === "Opening" && (menuProofs(item).menus.has(control.name) || toldMenus(item).has(control.name));
  }
  return interaction.event === "Click" && menuProofs(item).items.has(control.name);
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
