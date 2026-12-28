import { z } from "zod";
import { adapter } from "../adapter.js";
import { selectionEvents } from "../inventory/coverage-manifest.js";
import type { CoverageManifest } from "../inventory/coverage-manifest-document.js";
import { hoveredTooltip, isProvable, menusOf, tellingControls, toldMenus } from "../inventory/reach.js";
import type { InventoryClass, InventoryControl, SourceInventory } from "../inventory/source-inventory-document.js";

/** The form a character opens in, by mode; the suite's cases show one of them. */
export const formOfMode: { readonly build: string; readonly career: string } = adapter.forms;

/** The mode whose cases open a class as their form, or null for any other class. */
export function modeOfForm(className: string): "build" | "career" | null {
  return className === formOfMode.build ? "build" : className === formOfMode.career ? "career" : null;
}

const PageSchema = z.strictObject({ tabControl: z.string().min(1), page: z.string().min(1), text: z.string().nullable() });
const TargetControlSchema = z.strictObject({ name: z.string().min(1), type: z.string().min(1), text: z.string().nullable() });

export const TargetSchema = z.strictObject({
  /**
   * `<Class>/<page>/…` for a group of controls, `<Class>/<page>/…#menu-<menu>` for a context menu and the items of it that
   * a capture of the shown menu can tell, `<Class>.<tabControl>#selection` for a tab control's selection bindings,
   * `<Class>#<handler>` for the provable bindings a handler handles, or `<Class>/<page>/…#tooltips-<control>` for a group of
   * controls whose tooltips no case shows, named by the first.
   */
  id: z.string().min(1),
  kind: z.enum(["controls", "selection", "handler", "tooltips"]),
  class: z.string().min(1),
  /** The mode whose form the class is, or null for a class no case opens as its form. */
  mode: z.enum(["build", "career"]).nullable(),
  /**
   * The tab pages that contain the target, outermost first; for a `handler` target the pages that contain every one of its
   * controls, where a context menu or an item of one stands for the controls its designer assigns the menu to, else for the
   * tree views whose nodes the code gives it.
   */
  pages: z.array(PageSchema),
  /**
   * The unobserved controls of a `controls` target, the controls of a `handler` target's bindings, or those a `tooltips`
   * target's hovers rest on; empty for `selection`.
   */
  controls: z.array(TargetControlSchema),
  /** The tab control and its pages of a `selection` target; null otherwise. */
  tabControl: z.strictObject({ name: z.string().min(1), pages: z.array(z.strictObject({ name: z.string().min(1), text: z.string().nullable() })) }).nullable(),
  /** The unexercised binding IDs of a `selection` or `handler` target; empty for `controls`. */
  interactions: z.array(z.string().min(1)),
  /**
   * For a `handler` target, the unproved prompts of its bindings that can show several message boxes (see `countedPrompts`),
   * each with its binding, ID and English text; empty otherwise.
   */
  prompts: z.array(z.strictObject({ interaction: z.string().min(1), id: z.string().min(1), text: z.string().min(1).nullable() })),
  /** The inventory's names of a `tooltips` target's tooltips, `<Class>.<control>` or `<Class>.<tree>.nodes`; absent otherwise. */
  tooltips: z.array(z.string().min(1)).optional(),
  /** For a `tooltips` target or a menu's `controls` target, what proves it, which no prompt text says; absent otherwise. */
  proof: z.string().min(1).optional(),
});
export type Target = z.infer<typeof TargetSchema>;
export type TargetPage = z.infer<typeof PageSchema>;

const CountSchema = z.number().int().positive();

/** `targets.json`: what discovery may aim at, and what lies out of the action vocabulary's reach. */
export const TargetsDocumentSchema = z.strictObject({
  schemaVersion: z.literal(3),
  baselineThread: z.string().min(1),
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  targets: z.array(TargetSchema),
  /**
   * Unobserved controls, and provable bindings left unexercised or with unproved prompts, that registry entries for this
   * source proved in full; and the unshown tooltips they showed, absent when there is none.
   */
  coveredByRegistry: z.strictObject({
    controls: z.number().int().nonnegative(), interactions: z.number().int().nonnegative(), tooltips: z.number().int().nonnegative().optional(),
  }),
  /**
   * Unexercised bindings no case-file action can prove, in all, per event and per control type: the WinForms type of the
   * bound control, or the class's base type for the class's own events and for a name the class declares no control by.
   */
  outOfReach: z.strictObject({
    total: z.number().int().nonnegative(),
    events: z.array(z.strictObject({ event: z.string().min(1), count: CountSchema })),
    types: z.array(z.strictObject({ type: z.string().min(1), count: CountSchema })),
  }),
});
export type TargetsDocument = z.infer<typeof TargetsDocumentSchema>;

export type TargetInput = {
  readonly baselineThread: string;
  readonly inventory: SourceInventory;
  readonly manifest: CoverageManifest;
  /** Control IDs, and binding and prompt proof IDs (see `promptProofId`), that registry entries for the inventory's source proved. */
  readonly provedControls: ReadonlySet<string>;
  readonly provedInteractions: ReadonlySet<string>;
  /** Tooltip names (`<Class>.<control>` or `<Class>.<tree>.nodes`) that registry entries for the inventory's source showed. */
  readonly provedTooltips?: ReadonlySet<string>;
};

/** What a `tooltips` target says proves it: the versioned prompt texts list no `hover`. */
const tooltipProof = "A hover on one of these controls, directly followed by a capture that shows its tooltip, proves that tooltip. "
  + "That capture proves nothing else, so capture what an action did before hovering. "
  + "On a tree view the hover rests on the selected node, whose note is the tooltip: the selected node must have a note, so select one that has.";
/** What a menu's target says proves it: the versioned prompt texts list no `contextMenu` without item. */
function menuProofText(menu: string, controls: readonly InventoryControl[]): string {
  return `A contextMenu with item null on ${controls.map((control) => control.name).join(" or ")}, directly followed by a capture, `
    + `shows the menu ${menu}; that capture proves the menu, its items and its Opening. `
    + "It proves nothing else, so capture what an action did before opening the menu. "
    + "On a tree view the menu is that of the selected node, so first select a node that has this menu.";
}
/** The most tooltips one target asks for: a plan has few captures, and each tooltip needs its own. */
const maximumTooltips = 3;

/**
 * The ID a proof of a binding's prompt has among a scenario's or the registry's proved bindings: `<binding>#<prompt>`. Binding
 * IDs hold no `#`.
 */
export function promptProofId(interaction: string, prompt: string): string {
  return `${interaction}#${prompt}`;
}

/**
 * The prompts a binding's coverage asks for: those with a text when its code can show several of them, and none when it can
 * show one or none, which the binding's own proof covers. A prompt without a text matches no message box, and one reached
 * only through an ambiguous call may be another class's, so neither asks for anything.
 */
export function countedPrompts<Prompt extends { readonly text: string | null; readonly ambiguous: boolean }>(prompts: readonly Prompt[]): readonly Prompt[] {
  const shown = prompts.filter((prompt) => prompt.text !== null && !prompt.ambiguous);
  return shown.length > 1 ? shown : [];
}

/** Whether a proved binding ID is a prompt proof ID (see `promptProofId`). */
export function isPromptProof(id: string): boolean {
  return id.includes("#");
}

function isType(control: Pick<InventoryControl, "type">, name: string): boolean {
  return control.type === name || control.type.endsWith(`.${name}`);
}

function lastSegment(type: string): string {
  return type.slice(type.lastIndexOf(".") + 1);
}

function ordinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** The tab pages that contain a control, outermost first; a tab page contains itself. */
export function pageChain(item: InventoryClass, control: InventoryControl): TargetPage[] {
  const byName = new Map(item.controls.map((entry) => [entry.name, entry]));
  const chain: TargetPage[] = [];
  const seen = new Set<string>();
  for (let current: InventoryControl | undefined = control; current !== undefined; current = current.parent === null ? undefined : byName.get(current.parent)) {
    if (seen.has(current.name)) break;
    seen.add(current.name);
    if (isType(current, "TabPage") && current.parent !== null) chain.unshift({ tabControl: current.parent, page: current.name, text: current.text });
  }
  return chain;
}

/**
 * The controls a plan shows to act on a control: a context menu, or an item of one, is reached through the controls its
 * designer assigns the menu to, else through the tree views whose nodes the code gives it; any other control is reached
 * as itself.
 */
function anchorsOf(item: InventoryClass, control: InventoryControl): InventoryControl[] {
  const menu = isType(control, "ContextMenuStrip") ? control.name : control.parent;
  if (menu === null) return [control];
  const designer = item.controls.filter((entry) => entry.contextMenu === menu);
  if (designer.length > 0) return designer;
  const nodes = item.controls.filter((entry) => menusOf(entry).includes(menu));
  return nodes.length > 0 ? nodes : [control];
}

/** The longest chain of tab pages that every chain starts with. */
function commonPages(chains: readonly (readonly TargetPage[])[]): TargetPage[] {
  const [first, ...rest] = chains;
  if (first === undefined) return [];
  let length = first.length;
  for (const chain of rest) {
    let shared = 0;
    while (shared < Math.min(length, chain.length) && chain[shared]!.tabControl === first[shared]!.tabControl && chain[shared]!.page === first[shared]!.page) shared++;
    length = shared;
  }
  return first.slice(0, length);
}

function targetId(className: string, pages: readonly TargetPage[]): string {
  return pages.length === 0 ? `${className}/-` : `${className}/${pages.map((page) => page.page).join("/")}`;
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function sortedCounts(counts: ReadonlyMap<string, number>): [string, number][] {
  return [...counts].sort(([left], [right]) => ordinal(left, right));
}

/**
 * Whether registry proofs leave nothing of a target computed without them: every control of a `controls` target, every
 * tooltip of a `tooltips` target, every binding and prompt of any other.
 */
export function isCovered(
  target: Target, proved: { readonly controls: ReadonlySet<string>; readonly interactions: ReadonlySet<string>; readonly tooltips?: ReadonlySet<string> },
): boolean {
  if (target.kind === "tooltips") return (target.tooltips ?? []).every((id) => proved.tooltips?.has(id) === true);
  return target.kind === "controls"
    ? target.controls.every((control) => proved.controls.has(`${target.class}.${control.name}`))
    : target.interactions.every((id) => proved.interactions.has(id)) && target.prompts.every((prompt) => proved.interactions.has(promptProofId(prompt.interaction, prompt.id)));
}

/**
 * The unshown tooltips of a class that a hover can show, grouped by page chain, at most `maximumTooltips` a target; and how
 * many more the registry showed.
 */
function tooltipTargets(
  item: InventoryClass, manifest: CoverageManifest, proved: ReadonlySet<string>,
): { targets: Target[]; covered: number } {
  const unshown = new Set((manifest.tooltips ?? []).flatMap((tooltip) => (tooltip.class === item.name && tooltip.status === "unshown" ? [tooltip.name] : [])));
  const groups = new Map<string, { pages: TargetPage[]; found: { control: InventoryControl; tooltip: string }[] }>();
  let covered = 0;
  for (const control of item.controls) {
    const tooltip = `${item.name}.${hoveredTooltip(control)}`;
    if (!unshown.has(tooltip)) continue;
    if (proved.has(tooltip)) {
      covered++;
      continue;
    }
    const pages = pageChain(item, control);
    const id = targetId(item.name, pages);
    const group = groups.get(id) ?? { pages, found: [] };
    group.found.push({ control, tooltip });
    groups.set(id, group);
  }
  const targets = [...groups].flatMap(([id, { pages, found }]) => Array.from({ length: Math.ceil(found.length / maximumTooltips) }, (_, index): Target => {
    const part = found.slice(index * maximumTooltips, (index + 1) * maximumTooltips);
    return {
      id: `${id}#tooltips-${part[0]!.control.name}`, kind: "tooltips", class: item.name, mode: modeOfForm(item.name), pages,
      controls: part.map(({ control }) => ({ name: control.name, type: control.type, text: control.text })), tabControl: null, interactions: [], prompts: [],
      tooltips: part.map((entry) => entry.tooltip), proof: tooltipProof,
    };
  }));
  return { targets, covered };
}

/**
 * The targets of a baseline: unobserved controls of the active and reachable classes grouped by class and page chain, those
 * of a context menu that a capture can tell grouped by menu (see `toldMenus`), tab
 * controls with unexercised selection bindings, handlers with provable bindings (see `isProvable`) that are unexercised or
 * have unproved prompts (see `countedPrompts`), and unshown tooltips (see `tooltipTargets`). Every other unexercised binding
 * is out of reach. What the registry proved for this source counts as covered. A selection binding is proved by a tab
 * selection, which no prompt proof follows, so its prompts count for nothing.
 */
export function computeTargets(input: TargetInput): TargetsDocument {
  const statuses = new Map(input.manifest.controls.map((control) => [control.id, control.status]));
  const bindings = new Map(input.manifest.interactions.map((interaction) => [interaction.id, interaction]));
  const groups = new Map<string, Target>();
  const coveredByRegistry: TargetsDocument["coveredByRegistry"] = { controls: 0, interactions: 0 };
  const outOfReachEvents = new Map<string, number>();
  const outOfReachTypes = new Map<string, number>();
  for (const item of input.inventory.classes) {
    const mode = modeOfForm(item.name);
    const byName = new Map(item.controls.map((entry) => [entry.name, entry]));
    // A shown menu and its items are seen together, by opening it: each menu is a target of its own.
    const menuOfMember = new Map([...toldMenus(item)].flatMap(([menu, items]) => [menu, ...items.values()].map((name) => [name, menu] as const)));
    for (const control of item.controls) {
      if (statuses.get(`${item.name}.${control.name}`) !== "unobserved") continue;
      if (input.provedControls.has(`${item.name}.${control.name}`)) {
        coveredByRegistry.controls++;
        continue;
      }
      const menu = menuOfMember.get(control.name);
      const openers = menu === undefined ? [] : tellingControls(item, menu);
      const pages = menu === undefined ? pageChain(item, control) : commonPages(openers.map((opener) => pageChain(item, opener)));
      const id = menu === undefined ? targetId(item.name, pages) : `${targetId(item.name, pages)}#menu-${menu}`;
      const target = groups.get(id) ?? {
        id, kind: "controls" as const, class: item.name, mode, pages, controls: [], tabControl: null, interactions: [], prompts: [],
        ...(menu === undefined ? {} : { proof: menuProofText(menu, openers) }),
      };
      target.controls.push({ name: control.name, type: control.type, text: control.text });
      groups.set(id, target);
    }
    const handlers = new Map<string, InventoryControl[]>();
    for (const interaction of item.interactions) {
      const manifested = bindings.get(interaction.id);
      if (manifested === undefined || manifested.status === "deferred") continue;
      const control = interaction.target === null ? undefined : byName.get(interaction.target);
      const selection = control !== undefined && interaction.member === null && isType(control, "TabControl") && selectionEvents.has(interaction.event);
      const unproved = selection ? [] : countedPrompts(manifested.prompts).filter((prompt) => prompt.status === "unproved");
      if (manifested.status === "exercised" && unproved.length === 0) continue;
      if (control === undefined || (!selection && !isProvable(item, interaction))) {
        if (manifested.status === "unexercised") {
          increment(outOfReachEvents, interaction.event);
          increment(outOfReachTypes, control?.formsType ?? lastSegment(item.baseType));
        }
        continue;
      }
      const open = manifested.status === "unexercised" && !input.provedInteractions.has(interaction.id);
      const prompts = unproved.filter((prompt) => !input.provedInteractions.has(promptProofId(interaction.id, prompt.id)));
      if (!open && prompts.length === 0) {
        coveredByRegistry.interactions++;
        continue;
      }
      if (selection) {
        const id = `${item.name}.${control.name}#selection`;
        const target = groups.get(id) ?? {
          id, kind: "selection" as const, class: item.name, mode, pages: pageChain(item, control), controls: [],
          tabControl: { name: control.name, pages: item.controls.filter((entry) => entry.parent === control.name && isType(entry, "TabPage")).map((entry) => ({ name: entry.name, text: entry.text })) },
          interactions: [], prompts: [],
        };
        target.interactions.push(interaction.id);
        groups.set(id, target);
        continue;
      }
      const id = `${item.name}#${interaction.handler}`;
      const target = groups.get(id) ?? { id, kind: "handler" as const, class: item.name, mode, pages: [], controls: [], tabControl: null, interactions: [], prompts: [] };
      if (open) target.interactions.push(interaction.id);
      target.prompts.push(...prompts.map((prompt) => ({ interaction: interaction.id, id: prompt.id, text: prompt.text })));
      const controls = handlers.get(id) ?? [];
      if (!controls.includes(control)) {
        controls.push(control);
        target.controls.push({ name: control.name, type: control.type, text: control.text });
      }
      handlers.set(id, controls);
      groups.set(id, target);
    }
    for (const [id, controls] of handlers) groups.get(id)!.pages = commonPages(controls.flatMap((control) => anchorsOf(item, control).map((anchor) => pageChain(item, anchor))));
    const tooltips = tooltipTargets(item, input.manifest, input.provedTooltips ?? new Set());
    for (const target of tooltips.targets) groups.set(target.id, target);
    if (tooltips.covered > 0) coveredByRegistry.tooltips = (coveredByRegistry.tooltips ?? 0) + tooltips.covered;
  }
  return {
    schemaVersion: 3, baselineThread: input.baselineThread, sourceSha256: input.inventory.sourceSha256,
    targets: [...groups.values()].sort((left, right) => ordinal(left.id, right.id)),
    coveredByRegistry,
    outOfReach: {
      total: [...outOfReachEvents.values()].reduce((sum, value) => sum + value, 0),
      events: sortedCounts(outOfReachEvents).map(([event, count]) => ({ event, count })),
      types: sortedCounts(outOfReachTypes).map(([type, count]) => ({ type, count })),
    },
  };
}
