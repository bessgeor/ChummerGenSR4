import { CaseActionTypeSchema } from "../../../contracts/generated/typescript/parity-cases.js";
import { scenarioPattern } from "../cases/case-plan.js";
import { withoutAccelerators } from "../inventory/reach.js";
import type { ContextFixture } from "./discovery-context.js";
import { planActionTypes, planExclusions, type Plan, type PlanAction, type PlanActionType } from "./job-schemas.js";
import { actingTypes, type VocabularyBinding, type VocabularyClass, type VocabularyControl } from "./plan-vocabulary.js";
import type { ScenarioAction } from "./registry-document.js";

export const maximumActions = 24;
export const maximumCaptures = 4;
export const maximumWaitMilliseconds = 10_000;
/** The longest text a `setValue` value or a `selectItem` item may have. */
export const maximumTextLength = 200;
/** Capture names follow the rule of scenario names: lower-case letters, digits and dashes. */
const captureName = scenarioPattern;

/** The actions of the case file schema the capture runner reads. */
export const caseFileActions: ReadonlySet<string> = new Set(CaseActionTypeSchema.options);

/**
 * What a plan may name: the fixture cases, the `waitFor` labels, the controls, menus, tabs and bindings of each class it may act
 * in, and the case file actions the capture runner performs (`caseFileActions`), without which a plan action cannot run.
 */
export type PlanVocabulary = {
  readonly fixtures: readonly Pick<ContextFixture, "case" | "form">[];
  readonly labels: ReadonlySet<string>;
  readonly classes: readonly VocabularyClass[];
  readonly caseActions: ReadonlySet<string>;
};

/** The fields a plan action may hold; each action type takes some of them and every other must be null. */
export const planFields = ["name", "label", "milliseconds", "control", "value", "item", "button"] as const;
type PlanField = (typeof planFields)[number];

/**
 * The window a plan acts in at one point: the classes it may be, since a binding's code may open one of several forms, and
 * what the code that opened it can do once it closes: show a message box, or open another of its forms.
 */
type Window = { readonly classes: readonly VocabularyClass[]; readonly openerPrompts: boolean; readonly openerOpens: readonly VocabularyClass[] };

/** One way the app may be at one point of a plan. */
type PlanState = {
  /** The windows a plan has entered, the case's form first. */
  readonly stack: readonly Window[];
  /** Whether the actions since the last acting action may leave a message box open for `answerMessageBox`. */
  readonly messageBox: boolean;
};

/**
 * What an action does to one state: the states it may lead to, or why it does not apply there. A `forbidden` action makes
 * the plan invalid whatever other states it applies in.
 */
type Step = { readonly next: readonly PlanState[] } | { readonly reasons: readonly string[]; readonly forbidden?: true };

type Rule = (action: PlanAction, where: string, state: PlanState, vocabulary: PlanVocabulary) => Step;

/** A state the action leaves as it is, unless there are reasons against the action. */
function same(state: PlanState, reasons: readonly string[] = []): Step {
  return reasons.length > 0 ? { reasons } : { next: [state] };
}

/** One plan action: the fields it takes, its rule in the window the plan acts in, and the case-file action it becomes. */
type PlanActionEntry = {
  /** The fields it needs. */
  readonly fields: readonly PlanField[];
  /** The fields it may also take. */
  readonly optional?: readonly PlanField[];
  readonly rule: Rule;
  readonly caseAction: (action: PlanAction) => ScenarioAction;
};

/** The events of a control that takes the focus, as `setValue` and `contextMenu` give it. */
const focusEvents: readonly string[] = ["Enter", "GotFocus"];

/** The events an acting action may raise on a control, which decide the forms it opens, its message boxes and whether it is unsafe. */
const raisedEvents: Readonly<Record<"setValue" | "click" | "selectItem", readonly string[]>> = {
  // A value typed into the focused control and left with Tab.
  setValue: [...focusEvents, "TextChanged", "ValueChanged", "SelectedIndexChanged", "SelectedValueChanged", "KeyDown", "KeyPress", "KeyUp", "Leave", "Validating", "Validated", "LostFocus"],
  click: ["Click", "CheckedChanged", "CheckStateChanged"],
  // A combo box that does not show its items while closed is opened to find the item and closed again.
  selectItem: ["DropDown", "DropDownClosed", "SelectedIndexChanged", "SelectedValueChanged", "BeforeSelect", "AfterSelect", "ItemSelectionChanged", "TextChanged"],
};

function top(state: PlanState): Window {
  return state.stack[state.stack.length - 1]!;
}

function names(window: Window): string {
  return window.classes.map((item) => item.name).join(" or ");
}

function textReasons(where: string, field: "value" | "item", text: string | null): string[] {
  if (text === null) return [];
  if (text.length === 0) return [`${where}: the ${field} is empty`];
  return text.length > maximumTextLength ? [`${where}: the ${field} has ${text.length} characters, at most ${maximumTextLength} allowed`] : [];
}

/**
 * The bindings an acting action raises and the classes of the current window it applies in, or the reasons it applies in
 * none: the control must be one of the class's own or of a user control it hosts, and its type must take the action.
 */
function resolveControl(action: PlanAction, where: string, window: Window, vocabulary: PlanVocabulary): { classes: VocabularyClass[]; raised: VocabularyBinding[]; controls: VocabularyControl[] } | { reasons: string[] } {
  const name = action.control!;
  const found = window.classes.flatMap((item) => [item, ...item.hosted].flatMap((owner) => {
    const control = owner.controls.find((entry) => entry.name === name);
    return control === undefined ? [] : [{ item, owner, control }];
  }));
  if (found.length === 0) {
    // A user control another class hosts that has the control: the plan is in a window that does not host it.
    const elsewhere = [...new Set(vocabulary.classes.flatMap((item) => item.hosted).filter((owner) => owner.controls.some((entry) => entry.name === name)).map((owner) => owner.name))].sort();
    const hint = elsewhere.length === 0 ? "" : `; ${elsewhere.join(" and ")} ${elsewhere.length === 1 ? "has" : "have"} one, which ${names(window)} does not host`;
    return { reasons: [`${where}: ${names(window)} has no control '${name}'${hint}`] };
  }
  const reasons: string[] = [];
  const fitting: { item: VocabularyClass; control: VocabularyControl; raised: VocabularyBinding[] }[] = [];
  for (const { item, owner, control } of found) {
    const why = takes(action, control, owner);
    const of = owner === item ? item.name : `${owner.name}, hosted by ${item.name},`;
    if (typeof why === "string") reasons.push(`${where}: ${control.name} of ${of} ${why}`);
    else fitting.push({ item, control, raised: why });
  }
  if (fitting.length === 0) return { reasons };
  return { classes: [...new Set(fitting.map((entry) => entry.item))], raised: fitting.flatMap((entry) => entry.raised), controls: fitting.map((entry) => entry.control) };
}

/** The bindings an action raises on a control that takes it, or why the control does not take it. */
function takes(action: PlanAction, control: VocabularyControl, item: Pick<VocabularyClass, "menus" | "bindings">): VocabularyBinding[] | string {
  if (action.type === "contextMenu") {
    if (control.menus.length === 0) return "has no context menu";
    const menus = item.menus.filter((menu) => control.menus.includes(menu.name));
    // Without an item the menu only opens: nothing is clicked.
    if (action.item === null) {
      const opening = new Set([...focusEvents.map((event) => `${control.name}\n${event}`), ...menus.map((menu) => `${menu.name}\nOpening`)]);
      return item.bindings.filter((binding) => opening.has(`${binding.control}\n${binding.event}`));
    }
    const wanted = action.item;
    const items = menus.flatMap((menu) => menu.items.filter((entry) => entry.text !== null && withoutAccelerators(entry.text) === wanted).map((entry) => ({ menu, entry })));
    if (items.length === 0) {
      return `has no context menu item '${wanted}' (${menus.map((menu) => menu.name).join(", ")}); name an item by its text without accelerator ampersands`;
    }
    const raised = new Set([
      ...focusEvents.map((event) => `${control.name}\n${event}`), ...menus.map((menu) => `${menu.name}\nOpening`), ...items.map(({ entry }) => `${entry.name}\nClick`),
    ]);
    return item.bindings.filter((binding) => raised.has(`${binding.control}\n${binding.event}`));
  }
  const type = action.type as keyof typeof actingTypes;
  if (!(actingTypes[type] as readonly string[]).includes(control.type)) return `is a ${control.type}, which does not take ${type}`;
  if (type === "setValue" && control.type === "ComboBox" && control.dropDownStyle === "DropDownList") {
    return "is a ComboBox with DropDownStyle DropDownList, which does not take setValue";
  }
  return item.bindings.filter((binding) => binding.control === control.name && raisedEvents[type].includes(binding.event));
}

/**
 * The rule of `setValue`, `click`, `selectItem` and `contextMenu`: a control of the window that takes the action, no unsafe
 * binding raised, and the windows it may leave. The inventory knows what a binding's code can do, not what it does in a
 * case: a binding that opens a form may also not open it, and a click that closes a dialog may instead show a message box
 * and leave the dialog open.
 */
const acting: Rule = (action, where, state, vocabulary) => {
  const reasons = action.type === "setValue" ? textReasons(where, "value", action.value) : action.type === "click" ? [] : textReasons(where, "item", action.item);
  const lacksText = (action.type === "setValue" && action.value === null) || (action.type === "selectItem" && action.item === null);
  if (action.control === null || lacksText) return same(state, reasons);
  const resolved = resolveControl(action, where, top(state), vocabulary);
  if ("reasons" in resolved) return { reasons: [...reasons, ...resolved.reasons] };
  const unsafe = resolved.raised.filter((binding) => binding.unsafe !== null);
  if (unsafe.length > 0) {
    return { reasons: [...reasons, ...unsafe.map((binding) => `${where}: it raises the unsafe binding ${binding.id} (${binding.unsafe})`)], forbidden: true };
  }
  if (reasons.length > 0) return { reasons };
  const prompts = resolved.raised.some((binding) => binding.prompts);
  const below = state.stack.slice(0, -1);
  const stays: PlanState = { stack: [...below, { ...top(state), classes: resolved.classes }], messageBox: prompts };
  // A menu that is only shown is closed again with nothing invoked, so the plan stays in its window.
  if (action.type === "contextMenu" && action.item === null) return { next: [stays] };
  const closes = action.type === "click"
    && (resolved.controls.some((control) => control.dialogResult !== null && control.dialogResult !== "None") || resolved.raised.some((binding) => binding.closes));
  const known = new Map(vocabulary.classes.map((item) => [item.name, item]));
  const opened = [...new Set(resolved.raised.flatMap((binding) => binding.opens))].sort().flatMap((name) => known.get(name) ?? []);
  if (closes) {
    if (below.length === 0) return { reasons: [`${where}: ${action.control} closes ${names(top(stays))}, the case's form`], forbidden: true };
    // The code that opened the dialog goes on once it closes, and may show a message box or open another form then, as the
    // code of the click itself may.
    const { openerPrompts, openerOpens } = top(state);
    const closed: PlanState = { stack: below, messageBox: prompts || openerPrompts };
    const following = [...new Set([...openerOpens, ...opened])];
    const next = following.length === 0 ? [] : [{ ...closed, stack: [...below, { classes: following, openerPrompts: closed.messageBox, openerOpens: following }] }];
    return { next: [closed, ...next, ...(prompts ? [stays] : [])] };
  }
  if (opened.length === 0) return { next: [stays] };
  return { next: [{ stack: [...stays.stack, { classes: opened, openerPrompts: prompts, openerOpens: opened }], messageBox: prompts }, stays] };
};

/** The events the mouse raises on a control it rests on, comes to and leaves. */
const pointerEvents: readonly string[] = ["MouseEnter", "MouseHover", "MouseMove", "MouseLeave"];

/**
 * The rule of `hover`: a control of the window, its own or a hosted one, that has a tooltip, and no unsafe binding on the
 * mouse events resting on it raises. It opens and changes nothing, so the plan stays where it was, in the classes that have it.
 */
const hovering: Rule = (action, where, state) => {
  const name = action.control;
  if (name === null) return same(state);
  const window = top(state);
  const found = window.classes.flatMap((item) => [item, ...item.hosted].flatMap((owner) => (
    owner.controls.some((entry) => entry.name === name && entry.tooltip === true) ? [{ item, owner }] : []
  )));
  if (found.length === 0) return { reasons: [`${where}: ${names(window)} has no control '${name}' with a tooltip`] };
  const unsafe = found.flatMap(({ owner }) => owner.bindings.filter((binding) => binding.control === name && binding.unsafe !== null && pointerEvents.includes(binding.event)));
  if (unsafe.length > 0) return { reasons: unsafe.map((binding) => `${where}: it raises the unsafe binding ${binding.id} (${binding.unsafe})`), forbidden: true };
  const classes = [...new Set(found.map((entry) => entry.item))];
  return { next: [{ ...state, stack: [...state.stack.slice(0, -1), { ...window, classes }] }] };
};

/** Every plan action, with its fields, its rule and its case-file action. */
export const planActions: Readonly<Record<PlanActionType, PlanActionEntry>> = {
  selectTab: {
    fields: ["name"],
    rule: (action, where, state) => {
      if (action.name === null) return same(state);
      const window = top(state);
      const showing = window.classes.filter((item) => item.tabTexts.includes(action.name!));
      if (showing.length === 0) return { reasons: [`${where}: '${action.name}' is not a known tab text of ${names(window)}`] };
      return { next: [{ stack: [...state.stack.slice(0, -1), { ...window, classes: showing }], messageBox: false }] };
    },
    caseAction: (action) => ({ type: "selectTab", name: action.name! }),
  },
  waitFor: {
    fields: ["label"],
    rule: (action, where, state, vocabulary) => same(state, action.label !== null && !vocabulary.labels.has(action.label) ? [`${where}: '${action.label}' is not a known label`] : []),
    caseAction: (action) => ({ type: "waitFor", label: action.label! }),
  },
  wait: {
    fields: ["milliseconds"],
    rule: (action, where, state) => same(state, action.milliseconds !== null
      && (!Number.isInteger(action.milliseconds) || action.milliseconds < 0 || action.milliseconds > maximumWaitMilliseconds)
      ? [`${where}: ${action.milliseconds} ms is not a whole number from 0 to ${maximumWaitMilliseconds}`] : []),
    caseAction: (action) => ({ type: "wait", milliseconds: action.milliseconds! }),
  },
  capture: {
    fields: ["name"],
    rule: (action, where, state) => same(state, action.name !== null && !captureName.test(action.name)
      ? [`${where}: the capture name '${action.name}' is not lower-case letters, digits and dashes`] : []),
    caseAction: (action) => ({ type: "capture", name: action.name! }),
  },
  setValue: { fields: ["control", "value"], rule: acting, caseAction: (action) => ({ type: "setValue", control: action.control!, value: action.value! }) },
  click: { fields: ["control"], rule: acting, caseAction: (action) => ({ type: "click", control: action.control! }) },
  selectItem: { fields: ["control", "item"], rule: acting, caseAction: (action) => ({ type: "selectItem", control: action.control!, item: action.item! }) },
  contextMenu: {
    fields: ["control"], optional: ["item"], rule: acting,
    caseAction: (action) => ({ type: "contextMenu", control: action.control!, ...(action.item === null ? {} : { item: action.item }) }),
  },
  answerMessageBox: {
    fields: ["button"],
    rule: (_action, where, state) => same(state, state.messageBox ? [] : [`${where}: no acting action before it since the last tab selection can show a message box`]),
    caseAction: (action) => ({ type: "answerMessageBox", button: action.button! }),
  },
  saveReload: {
    fields: [],
    rule: (_action, where, state) => {
      if (state.stack.length > 1) return { reasons: [`${where}: it saves and reopens the character from its form, but the plan acts in ${names(top(state))}`] };
      return { next: [{ ...state, messageBox: false }] };
    },
    caseAction: () => ({ type: "saveReload" }),
  },
  hover: { fields: ["control"], rule: hovering, caseAction: (action) => ({ type: "hover", control: action.control! }) },
};

/**
 * Every way the plan actions and the exclusions fall out of step with the case file schema's actions: a schema action in neither,
 * one in both, an exclusion without its reason, or a plan action without its fields, rule or case-file action.
 */
export function vocabularyGaps(schemaActions: readonly string[]): string[] {
  const listed = new Set<string>(planActionTypes);
  const excluded = new Map<string, string>(Object.entries(planExclusions));
  const gaps: string[] = [];
  for (const action of schemaActions) {
    if (!listed.has(action) && !excluded.has(action)) gaps.push(`the case file action '${action}' is neither a plan action nor excluded with a reason`);
    if (listed.has(action) && excluded.has(action)) gaps.push(`the case file action '${action}' is both a plan action and excluded`);
  }
  for (const [action, reason] of excluded) if (reason.trim().length === 0) gaps.push(`the exclusion of '${action}' has no reason`);
  for (const action of planActionTypes) {
    const entry = (planActions as Partial<Record<string, PlanActionEntry>>)[action];
    if (entry === undefined || !Array.isArray(entry.fields) || typeof entry.rule !== "function" || typeof entry.caseAction !== "function") {
      gaps.push(`the plan action '${action}' has no fields, rule or case-file action`);
    }
  }
  return gaps;
}

function isPlanAction(type: PlanAction["type"]): type is PlanActionType {
  return (planActionTypes as readonly string[]).includes(type);
}

/** A state's text, the same for two states a plan goes on alike in. */
function stateKey(state: PlanState): string {
  return JSON.stringify([state.messageBox, state.stack.map((window) => [window.openerPrompts, window.openerOpens.map((item) => item.name).sort(), window.classes.map((item) => item.name).sort()])]);
}

/**
 * The states an action may lead to from any of the states the app may be in, or the reasons it applies in none of them:
 * those of the first, in which every form a binding can open did open.
 */
function advance(action: PlanAction, where: string, states: readonly PlanState[], vocabulary: PlanVocabulary): { states: readonly PlanState[]; reasons: readonly string[] } {
  const steps = states.map((state) => planActions[action.type as PlanActionType].rule(action, where, state, vocabulary));
  const forbidden = steps.flatMap((step) => ("reasons" in step && step.forbidden === true ? step.reasons : []));
  if (forbidden.length > 0) return { states, reasons: [...new Set(forbidden)] };
  const next = steps.flatMap((step) => ("next" in step ? step.next : []));
  if (next.length > 0) return { states: [...new Map(next.map((state) => [stateKey(state), state])).values()], reasons: [] };
  return { states, reasons: steps.flatMap((step) => ("reasons" in step ? [step.reasons] : []))[0] ?? [] };
}

/** The states a plan action may lead to, and every reason against it. */
function planStep(action: PlanAction, index: number, states: readonly PlanState[], vocabulary: PlanVocabulary): { states: readonly PlanState[]; reasons: readonly string[] } {
  const where = `action ${index + 1} (${action.type})`;
  if (!isPlanAction(action.type)) return { states, reasons: [`${where}: ${action.type} is not a plan action: ${planExclusions[action.type]}`] };
  if (!vocabulary.caseActions.has(action.type)) return { states, reasons: [`${where}: the capture runner's case file schema has no ${action.type} action`] };
  const entry = planActions[action.type];
  const reasons: string[] = [];
  for (const field of planFields) {
    const wanted = entry.fields.includes(field);
    if (wanted && action[field] === null) reasons.push(`${where}: it needs ${field}`);
    if (!wanted && entry.optional?.includes(field) !== true && action[field] !== null) reasons.push(`${where}: it takes no ${field}`);
  }
  if (action.optional !== null) reasons.push(`${where}: optional is not allowed in a plan`);
  const advanced = advance(action, where, states, vocabulary);
  return { states: advanced.states, reasons: [...reasons, ...advanced.reasons] };
}

/**
 * Every reason a plan breaks the action vocabulary; empty for a valid plan, which alone may use the desktop lane. Each action
 * is checked in the windows the plan may act in at that point: the case's form, a form an acting action's binding can open, or
 * still the form before it when the binding did not open one, and back in that form after a click that closes its dialog.
 * An action is valid when it applies in one of them; the capture runner fails a plan whose window the app does not show.
 */
export function validatePlan(plan: Plan, vocabulary: PlanVocabulary): string[] {
  const reasons: string[] = [];
  const fixture = vocabulary.fixtures.find((item) => item.case === plan.case);
  if (fixture === undefined) reasons.push(`the case '${plan.case}' is not a fixture case of the case file`);
  if (plan.actions.length > maximumActions) reasons.push(`${plan.actions.length} actions, at most ${maximumActions} allowed`);
  const form = fixture === undefined ? undefined : vocabulary.classes.find((item) => item.name === fixture.form);
  if (fixture !== undefined && form === undefined) reasons.push(`the case's form ${fixture.form} is not a class of the plan vocabulary`);
  if (form !== undefined) {
    let states: readonly PlanState[] = [{ stack: [{ classes: [form], openerPrompts: false, openerOpens: [] }], messageBox: false }];
    for (const [index, action] of plan.actions.entries()) {
      const step = planStep(action, index, states, vocabulary);
      states = step.states;
      reasons.push(...step.reasons);
    }
  }
  const captures = plan.actions.filter((action) => action.type === "capture").map((action) => action.name ?? "");
  if (captures.length < 1 || captures.length > maximumCaptures) reasons.push(`${captures.length} captures, expected 1 to ${maximumCaptures}`);
  const repeated = [...new Set(captures.filter((name, index) => captures.indexOf(name) !== index))];
  if (repeated.length > 0) reasons.push(`capture names used twice: ${repeated.join(", ")}`);
  if (plan.actions.length > 0 && plan.actions.at(-1)!.type !== "capture") reasons.push("the plan does not end with a capture");
  return reasons;
}

/** The tab names some actions select, in order, each once. */
export function selectedTabNames(actions: readonly { readonly type: string; readonly name?: string | null | undefined }[]): string[] {
  return [...new Set(actions.filter((action) => action.type === "selectTab").map((action) => action.name ?? ""))];
}

/** The actions that act on a control by its name, `hover` with the pointer only. */
const controlActions: ReadonlySet<string> = new Set(["setValue", "click", "selectItem", "contextMenu", "hover"]);

/** The controls some actions act on (`setValue`, `click`, `selectItem`, `contextMenu`, `hover`), in order, each once. */
export function actedControlNames(actions: readonly { readonly type: string; readonly control?: string | null | undefined }[]): string[] {
  return [...new Set(actions.filter((action) => controlActions.has(action.type) && typeof action.control === "string").map((action) => action.control!))];
}

/** A valid plan's actions as a case file states them. */
export function scenarioActions(plan: Plan): ScenarioAction[] {
  return plan.actions.map((action): ScenarioAction => {
    if (!isPlanAction(action.type)) throw new Error(`An ${action.type} action is not part of a valid plan.`);
    return planActions[action.type].caseAction(action);
  });
}
