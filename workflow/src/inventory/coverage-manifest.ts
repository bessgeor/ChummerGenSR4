import { SetupError } from "../host/setup-error.js";
import type {
  ActionProof, CoverageManifest, ExerciseProof, ManifestControl, ManifestInteraction, ManifestTooltip, PromptProof, PromptStatus, TabProof, TupleStatus,
} from "./coverage-manifest-document.js";
import type { ActionObservation, CaptureObservation, RunObservation } from "./run-observations.js";
import { hoveredTooltip, menuItemsByText, openedMenu, toldMenus } from "./reach.js";
import { checkScope, deferral, type Scope } from "./scope.js";
import type { InventoryClass, InventoryControl, InventoryPrompt, SourceInventory } from "./source-inventory-document.js";
import { ClassIndex, isWindowless, matchTree, messageBoxTexts, promptMatches, shownMenu, type TreeMatch } from "./tree-matching.js";

/** The events a tab control raises when its selected page changes. */
export const selectionEvents: ReadonlySet<string> = new Set(["SelectedIndexChanged", "Selected", "Selecting", "Deselecting", "Deselected"]);

/** The actions that act on a named control: `<type>:<control>` or `<type>:<control>=<text>`. */
const actingTypes: ReadonlySet<string> = new Set(["setValue", "click", "selectItem", "contextMenu"]);

/**
 * The events a `setValue`, `click` or `selectItem` raises on its control, by the control's WinForms type: a click raises
 * `Click`, and `CheckedChanged` on a check box or radio button too. The capture runner fails the action when it changed nothing.
 */
export function actionEvents(type: "setValue" | "click" | "selectItem", formsType: string): readonly string[] {
  switch (type) {
    case "setValue": return ["TextChanged", "ValueChanged"];
    case "click": return formsType === "CheckBox" || formsType === "RadioButton" ? ["Click", "CheckedChanged"] : ["Click"];
    case "selectItem": return ["SelectedIndexChanged", "SelectedValueChanged", "AfterSelect"];
  }
}

/** Actions that may stand between an acting action and the capture that shows its control. */
const passiveActions: readonly string[] = ["wait:", "waitFor:"];

/** Whether an action changes the app other than by selecting a tab: it may change the visible page by itself. */
function changesTheApp(action: string): boolean {
  return actingTarget(action) !== null || action.startsWith("answerMessageBox:") || action === "saveReload";
}

/** A case as planned: its captures in action order. */
export type PlannedCaptures = { readonly name: string; readonly mode: "build" | "career"; readonly captures: readonly string[] };

export type ManifestInput = {
  readonly inventory: SourceInventory;
  readonly scope: Scope;
  /** The scope file's path as the manifest names it. */
  readonly scopePath: string;
  readonly plan: readonly PlannedCaptures[];
  readonly runs: readonly RunObservation[];
};

type Seen = { readonly case: string; readonly capture: string };
/** A planned case's run with the case's captures and the action indexes of its tab selections. */
type CaseRun = {
  readonly run: RunObservation;
  readonly captures: readonly CaptureObservation[];
  readonly selectTabs: readonly number[];
  readonly actions: readonly ActionObservation[];
};
type Matched = CaptureObservation & { readonly actionIndex: number; readonly match: TreeMatch };

/** Each planned case's run; a case in two runs, or a run's case that no plan holds, is a setup error. */
function runsByCase(plan: readonly PlannedCaptures[], runs: readonly RunObservation[]): Map<string, CaseRun> {
  const planned = new Set(plan.map((item) => item.name));
  const found = new Map<string, CaseRun>();
  for (const run of runs) {
    for (const item of run.cases) {
      if (!planned.has(item.case)) throw new SetupError(`The capture run ${run.runFolder} holds the case ${item.case}, which no plan holds.`);
      const other = found.get(item.case);
      if (other !== undefined) throw new SetupError(`The case ${item.case} is in two capture runs: ${other.run.runFolder} and ${run.runFolder}.`);
      found.set(item.case, { run, captures: item.captures, selectTabs: item.selectTabs, actions: item.actions });
    }
  }
  return found;
}

function appendTo<Value>(map: Map<string, Value[]>, key: string, value: Value): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

/**
 * Whether a hover's tooltip or a shown context menu is drawn over the picture of a capture, which its tree then holds. It
 * hides what lies under it, so such a capture compares the tooltip or the menu only: it shows no other control, and it
 * compares nothing another action did.
 */
function showsOverlay(capture: Matched): boolean {
  return capture.nodes!.some((node) => node.controlType === "ControlType.ToolTip") || shownMenu(capture.nodes!) !== null;
}

/**
 * The proofs that a `selectTab` changed a tab control's visible page between two consecutive performed captures of a
 * case; an action between them that changes the app otherwise could have changed the page too, so it leaves no proof.
 * Nor does a second capture with a tooltip or menu over it, which could hide how the page differs.
 */
function exerciseProofs(
  caseName: string, matched: readonly Matched[], selectTabs: readonly number[], actions: readonly ActionObservation[], into: Map<string, TabProof[]>,
): void {
  for (let position = 1; position < matched.length; position++) {
    const from = matched[position - 1]!;
    const to = matched[position]!;
    if (showsOverlay(to) || !selectTabs.some((index) => index > from.actionIndex && index < to.actionIndex)) continue;
    if (actions.some((record) => record.index > from.actionIndex && record.index < to.actionIndex && changesTheApp(record.action))) continue;
    for (const [tabControl, toPage] of to.match.pages) {
      const fromPage = from.match.pages.get(tabControl);
      if (fromPage === undefined || fromPage === toPage) continue;
      appendTo(into, tabControl, { case: caseName, from: from.capture, to: to.capture, fromPage, toPage });
    }
  }
}

/** An acting action's type, control and text, from its description `<type>:<control>` or `<type>:<control>=<text>`. */
function actingTarget(action: string): { readonly type: string; readonly control: string; readonly text: string | null } | null {
  const colon = action.indexOf(":");
  const type = action.slice(0, colon);
  if (colon < 0 || !actingTypes.has(type)) return null;
  const rest = action.slice(colon + 1);
  const equals = rest.indexOf("=");
  return equals < 0 ? { type, control: rest, text: null } : { type, control: rest.slice(0, equals), text: rest.slice(equals + 1) };
}

/**
 * The binding keys `<Class>.<control>\n<event>` an acting action proves on a control of a class. A `contextMenu` proves
 * the `Click` of the one item of the control's context menus with the invoked text and the `Opening` of that item's menu
 * (see `menuItemsByText`), and nothing of the control itself.
 */
function provedKeys(item: InventoryClass, control: InventoryControl, type: string, text: string | null): string[] {
  if (type !== "contextMenu") {
    return actionEvents(type as "setValue" | "click" | "selectItem", control.formsType).map((event) => `${item.name}.${control.name}\n${event}`);
  }
  const found = text === null ? undefined : menuItemsByText(item, control).get(text);
  return found === undefined ? [] : [`${item.name}.${found.menu}\nOpening`, `${item.name}.${found.item}\nClick`];
}

/**
 * The performed capture right before (`step` -1) or after (1) the action at a position of a case, with only `wait` and
 * `waitFor` actions between; undefined when something else stands there.
 */
function capturesAround(matched: readonly Matched[], actions: readonly ActionObservation[]): (position: number, step: -1 | 1) => Matched | undefined {
  const byIndex = new Map(matched.map((item) => [item.actionIndex, item]));
  const passive = (index: number) => passiveActions.some((prefix) => actions[index]!.action.startsWith(prefix));
  return (position, step) => {
    let at = position + step;
    while (at >= 0 && at < actions.length && passive(at)) at += step;
    return at < 0 || at >= actions.length ? undefined : byIndex.get(actions[at]!.index);
  };
}

/**
 * The one class whose control of this name a capture matched, with the control; null when none or several did, as the runner
 * then acted on one of them and the tree cannot tell which.
 */
function matchedControl(
  capture: Matched, name: string, classes: ReadonlyMap<string, InventoryClass>,
): { readonly owner: InventoryClass; readonly control: InventoryControl } | null {
  const controls = [...capture.match.controls].filter((control) => control.slice(control.indexOf(".") + 1) === name);
  if (controls.length !== 1) return null;
  const owner = classes.get(controls[0]!.slice(0, controls[0]!.indexOf(".")));
  const control = owner?.controls.find((entry) => entry.name === name);
  if (owner === undefined || control === undefined) throw new Error(`The tree matched ${controls[0]}, which the inventory does not declare.`);
  return { owner, control };
}

/** The names of the tree items of the tree view of a control name. */
function treeItemNames(nodes: NonNullable<Matched["nodes"]>, tree: string): ReadonlySet<string> {
  const inside: boolean[] = [];
  nodes.forEach((node, index) => {
    inside[index] = node.automationId === tree || (node.parent !== null && inside[node.parent] === true);
  });
  return new Set(nodes.filter((node, index) => inside[index] === true && node.controlType === "ControlType.TreeItem").map((node) => node.name));
}

/**
 * The proofs of performed `hover` actions, keyed by the tooltip they showed: the capture before the hover (see
 * `capturesAround`) matched the control in exactly one class, that class lists the tooltip, and the tree of the capture after
 * it has a tooltip with a text. A hover on a tree view rests on its selected node, so it shows the tree's `nodes` tooltip only;
 * a tooltip that is the name of one of the tree's items is the one the tree shows for a name it cuts off, and proves nothing.
 */
function tooltipProofs(
  caseName: string, matched: readonly Matched[], actions: readonly ActionObservation[], classes: ReadonlyMap<string, InventoryClass>,
  into: Map<string, ActionProof[]>,
): void {
  const around = capturesAround(matched, actions);
  actions.forEach((record, position) => {
    if (record.outcome !== "performed" || !record.action.startsWith("hover:")) return;
    const before = around(position, -1);
    const after = around(position, 1);
    if (before === undefined || after === undefined) return;
    const texts = after.nodes!.flatMap((node) => (node.controlType === "ControlType.ToolTip" && node.name !== "" ? [node.name] : []));
    if (texts.length === 0) return;
    const found = matchedControl(before, record.action.slice("hover:".length), classes);
    if (found === null) return;
    const tooltip = hoveredTooltip(found.control);
    if (!(found.owner.tooltips ?? []).includes(tooltip)) return;
    if (found.control.formsType === "TreeView") {
      const names = treeItemNames(before.nodes!, found.control.name);
      if (texts.some((text) => names.has(text))) return;
    }
    appendTo(into, `${found.owner.name}.${tooltip}`, { case: caseName, capture: after.capture, action: record.action, actionIndex: record.index });
  });
}

/**
 * The proofs of performed `setValue`, `click`, `selectItem` and `contextMenu` actions, keyed `<Class>.<control>\n<event>`:
 * the latest performed capture before the action, with only `wait` and `waitFor` actions after it, must have matched the
 * control in exactly one class. With two, the runner acted on one of them, and the tree cannot tell which. The first
 * capture after the action is what compares it, so one with a tooltip or menu over it leaves no proof. A `contextMenu`
 * without item has its own proofs (see `menuProofs`).
 */
function actionProofs(
  caseName: string, matched: readonly Matched[], actions: readonly ActionObservation[], classes: ReadonlyMap<string, InventoryClass>,
  into: Map<string, ActionProof[]>, prompted: Map<string, PromptEvidence[]>,
): void {
  const around = capturesAround(matched, actions);
  actions.forEach((record, position) => {
    const target = record.outcome === "performed" ? actingTarget(record.action) : null;
    if (target === null) return;
    const capture = around(position, -1);
    if (capture === undefined) return;
    const found = matchedControl(capture, target.control, classes);
    if (found === null) return;
    const compared = matched.find((item) => item.actionIndex > record.index);
    if (compared !== undefined && showsOverlay(compared)) return;
    const { owner, control } = found;
    const next = around(position, 1);
    const shown = next === undefined ? [] : messageBoxTexts(next.nodes!);
    for (const key of provedKeys(owner, control, target.type, target.text)) {
      appendTo(into, key, { case: caseName, capture: capture.capture, action: record.action, actionIndex: record.index });
      if (shown.length > 0) appendTo(prompted, key, { proof: { case: caseName, capture: next!.capture, action: record.action, actionIndex: record.index }, shown });
    }
  });
}

/**
 * What performed `contextMenu` actions without item showed: the capture before the action (see `capturesAround`) matched
 * the control in exactly one class, and the tree of the capture after it holds a menu that `openedMenu` tells among the
 * control's. That capture is where the menu and each item it can tell, whose name exactly one of the shown items has, are
 * seen; and it proves the menu's `Opening`.
 */
function menuProofs(
  caseName: string, matched: readonly Matched[], actions: readonly ActionObservation[], classes: ReadonlyMap<string, InventoryClass>,
  seen: Map<string, Seen[]>, acted: Map<string, ActionProof[]>,
): void {
  const around = capturesAround(matched, actions);
  actions.forEach((record, position) => {
    const target = record.outcome === "performed" ? actingTarget(record.action) : null;
    if (target === null || target.type !== "contextMenu" || target.text !== null) return;
    const before = around(position, -1);
    const after = around(position, 1);
    if (before === undefined || after === undefined) return;
    const shown = shownMenu(after.nodes!);
    const found = matchedControl(before, target.control, classes);
    if (shown === null || found === null) return;
    const { owner, control } = found;
    const menu = openedMenu(owner, control, shown.windowName, shown.items);
    if (menu === null) return;
    const where = { case: caseName, capture: after.capture };
    appendTo(seen, `${owner.name}.${menu}`, where);
    for (const [text, name] of toldMenus(owner).get(menu) ?? []) {
      if (shown.items.filter((item) => item === text).length === 1) appendTo(seen, `${owner.name}.${name}`, where);
    }
    appendTo(acted, `${owner.name}.${menu}\nOpening`, { ...where, action: record.action, actionIndex: record.index });
  });
}

/** A capture's message box texts right after an acting action, with only `wait` and `waitFor` between, that proved a binding. */
type PromptEvidence = { readonly proof: PromptProof; readonly shown: readonly string[] };

/** Each prompt of a binding, proved when a capture after an action that proved the binding shows a message box with its text. */
function promptStatuses(prompts: readonly InventoryPrompt[], evidence: readonly PromptEvidence[]): PromptStatus[] {
  return prompts.map((prompt): PromptStatus => {
    const proofs = evidence.filter((item) => item.shown.some((text) => promptMatches(prompt.text, text))).map((item) => item.proof);
    const fields = { id: prompt.id, text: prompt.text, ambiguous: prompt.ambiguous };
    return proofs.length === 0 ? { ...fields, status: "unproved" } : { ...fields, status: "proved", proofs };
  });
}

/**
 * Joins the source inventory, the scope, the plan and the capture runs. A control is observed only where a recorded tree
 * matched it, and a binding is exercised only with a proof from consecutive captures; nothing is inferred from the source.
 */
export function buildCoverageManifest(input: ManifestInput): CoverageManifest {
  const { inventory, scope } = input;
  const reach = checkScope(scope, inventory, input.scopePath);
  const index = new ClassIndex(inventory.classes);
  const cases = runsByCase(input.plan, input.runs);
  const byClass = new Map(inventory.classes.map((item) => [item.name, item]));

  const tuples: CoverageManifest["tuples"] = [];
  const seen = new Map<string, Seen[]>();
  const proofs = new Map<string, TabProof[]>();
  const acted = new Map<string, ActionProof[]>();
  const prompted = new Map<string, PromptEvidence[]>();
  const hovered = new Map<string, ActionProof[]>();
  const unresolved: CoverageManifest["unresolved"] = [];
  for (const planned of input.plan) {
    const found = cases.get(planned.name);
    for (const capture of planned.captures) {
      const observation = found?.captures.find((item) => item.capture === capture);
      if (found !== undefined && observation === undefined) throw new SetupError(`The capture run ${found.run.runFolder} does not plan the capture ${planned.name}/${capture}.`);
      const status: TupleStatus = observation === undefined ? "not-captured" : observation.outcome === "performed" ? "observed" : observation.outcome;
      tuples.push({ case: planned.name, mode: planned.mode, capture, status, runId: found?.run.runId ?? null });
    }
    if (found === undefined) continue;
    const matched: Matched[] = found.captures.flatMap((item) => {
      if (item.nodes === null) return [];
      if (item.actionIndex === null) throw new SetupError(`The capture run ${found.run.runFolder} has a tree for ${planned.name}/${item.capture} but no capture action.`);
      return [{ ...item, actionIndex: item.actionIndex, match: matchTree(item.nodes, index) }];
    }).sort((left, right) => left.actionIndex - right.actionIndex);
    for (const item of matched) {
      if (!showsOverlay(item)) for (const control of item.match.controls) appendTo(seen, control, { case: planned.name, capture: item.capture });
      if (item.match.unresolved.length > 0) unresolved.push({ case: planned.name, capture: item.capture, automationIds: [...item.match.unresolved] });
    }
    exerciseProofs(planned.name, matched, found.selectTabs, found.actions, proofs);
    actionProofs(planned.name, matched, found.actions, byClass, acted, prompted);
    tooltipProofs(planned.name, matched, found.actions, byClass, hovered);
    menuProofs(planned.name, matched, found.actions, byClass, seen, acted);
  }

  const controls: ManifestControl[] = [];
  const interactions: ManifestInteraction[] = [];
  const tooltips: ManifestTooltip[] = [];
  const classes: CoverageManifest["classes"] = [];
  for (const item of inventory.classes) {
    const declared = scope.classes[item.name]!;
    const entries = reach.reachable.get(item.name);
    const classScope = entries === undefined ? declared.scope : "reachable";
    const classDeferral = entries === undefined ? deferral(scope, item.name, null) : null;
    // A menu, or an item of one, that a capture of the shown menu can tell is one to observe.
    const told = new Set([...toldMenus(item)].flatMap(([menu, items]) => [menu, ...items.values()]));
    const classControls = item.controls.map((control): ManifestControl => {
      const base = { id: `${item.name}.${control.name}`, class: item.name, name: control.name, type: control.type };
      if (classDeferral !== null) return { ...base, status: "deferred", reason: classDeferral };
      const where = seen.get(base.id);
      if (where !== undefined) return { ...base, status: "observed", seenIn: where };
      return { ...base, status: isWindowless(control.type) && !told.has(control.name) ? "windowless" : "unobserved" };
    });
    const classInteractions = item.interactions.map((interaction): ManifestInteraction => {
      const base = {
        id: interaction.id, class: item.name, target: interaction.target, event: interaction.event,
        handler: interaction.handler, handlerFile: interaction.handlerFile, handlerLine: interaction.handlerLine,
      };
      const why = classDeferral ?? scope.deferredEvents[interaction.event] ?? reach.unsafe.get(interaction.id) ?? null;
      if (why !== null) return { ...base, status: "deferred", reason: why };
      const direct = interaction.target !== null && interaction.member === null;
      const key = `${item.name}.${interaction.target}\n${interaction.event}`;
      const proven: ExerciseProof[] = [
        ...(direct && selectionEvents.has(interaction.event) ? proofs.get(`${item.name}.${interaction.target}`) ?? [] : []),
        ...(direct ? acted.get(key) ?? [] : []),
      ];
      const prompts = promptStatuses(interaction.prompts, direct ? prompted.get(key) ?? [] : []);
      return proven.length === 0 ? { ...base, status: "unexercised", prompts } : { ...base, status: "exercised", proofs: proven, prompts };
    });
    controls.push(...classControls);
    interactions.push(...classInteractions);
    tooltips.push(...(item.tooltips ?? []).map((tooltip): ManifestTooltip => {
      const base = { name: `${item.name}.${tooltip}`, class: item.name };
      if (classDeferral !== null) return { ...base, status: "deferred", reason: classDeferral };
      const proofs = hovered.get(base.name);
      return proofs === undefined ? { ...base, status: "unshown" } : { ...base, status: "shown", proofs };
    }));
    classes.push({
      name: item.name, scope: classScope, reason: declared.reason, entries: entries === undefined ? [] : [...entries],
      controls: classControls.filter((control) => control.status !== "windowless").length,
      observedControls: classControls.filter((control) => control.status === "observed").length,
      windowlessControls: classControls.filter((control) => control.status === "windowless").length,
      interactions: classInteractions.length,
      exercisedInteractions: classInteractions.filter((interaction) => interaction.status === "exercised").length,
      deferredInteractions: classInteractions.filter((interaction) => interaction.status === "deferred").length,
    });
  }

  const tupleCount = (status: TupleStatus) => tuples.filter((tuple) => tuple.status === status).length;
  return {
    schemaVersion: 3,
    sourceSha256: inventory.sourceSha256,
    scope: { path: input.scopePath, sha256: scope.sha256 },
    runs: input.runs.map((run) => ({ runId: run.runId, runFolder: run.runFolder, candidateSha256: run.candidateSha256 })),
    tuples, classes, controls, interactions, tooltips, unresolved,
    totals: {
      classes: classes.length,
      activeClasses: classes.filter((item) => item.scope === "active").length,
      reachableClasses: classes.filter((item) => item.scope === "reachable").length,
      controls: {
        active: controls.filter((control) => control.status === "observed" || control.status === "unobserved").length,
        observed: controls.filter((control) => control.status === "observed").length,
        windowless: controls.filter((control) => control.status === "windowless").length,
        deferred: controls.filter((control) => control.status === "deferred").length,
      },
      interactions: {
        active: interactions.filter((interaction) => interaction.status !== "deferred").length,
        exercised: interactions.filter((interaction) => interaction.status === "exercised").length,
        deferred: interactions.filter((interaction) => interaction.status === "deferred").length,
      },
      tuples: {
        planned: tuples.length, observed: tupleCount("observed"), failed: tupleCount("failed"), filtered: tupleCount("filtered"), missing: tupleCount("missing"),
        "not-run": tupleCount("not-run"), "optional-absent": tupleCount("optional-absent"), "skipped-optional": tupleCount("skipped-optional"),
        "not-captured": tupleCount("not-captured"),
      },
      unresolved: unresolved.reduce((sum, item) => sum + item.automationIds.length, 0),
    },
  };
}
