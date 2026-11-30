import { SetupError } from "../host/setup-error.js";
import { bodyFacts, type BodyFacts, type Call, type CodeFile, type CodeMethod, type Token } from "./code-parser.js";

/** Types whose use opens a window or a connection outside the app's forms under test. */
const effectTypes: readonly string[] = [
  "OpenFileDialog", "SaveFileDialog", "FolderBrowserDialog", "PrintDocument", "PrintPreviewDialog", "frmViewer", "HttpWebRequest", "WebClient", "HttpClient",
];
/** Static calls that start another program or end the app. */
const effectMembers: readonly string[] = ["Process.Start", "Application.Exit"];
/** Every effect in the order a reason lists them. */
export const effectOrder: readonly string[] = [
  "OpenFileDialog", "SaveFileDialog", "FolderBrowserDialog", "Process.Start", "PrintDocument", "PrintPreviewDialog", "frmViewer",
  "HttpWebRequest", "WebClient", "HttpClient", "Application.Exit", "Close", "Dispose",
];
const closingCalls: ReadonlySet<string> = new Set(["Close", "Dispose"]);
const mdiSources: ReadonlySet<string> = new Set(["MdiChildren", "ActiveMdiChild"]);
/** Receivers that name the calling instance, whose own methods a call resolves to first. */
export const ownReceivers: ReadonlySet<string> = new Set(["this", "base"]);
/** The designer's layout method: it creates the form's controls and components, and showing none of them is an effect. */
const layoutMethod = "InitializeComponent";

/**
 * One part of the text a message box shows: a language string by its key (with the method and line that name it), literal
 * text, or a part the code computes, by its source.
 */
export type PromptPart =
  | { readonly kind: "language"; readonly key: string; readonly method: string; readonly file: string; readonly line: number }
  | { readonly kind: "literal"; readonly text: string }
  | { readonly kind: "computed"; readonly source: string };

/**
 * What a binding's handler reaches: the form classes it creates, the texts of the message boxes it shows (each as its
 * parts, by their ID), its effects, and whether it closes its own form.
 */
export type Reach = {
  readonly opens: readonly string[]; readonly prompts: readonly (readonly PromptPart[])[]; readonly effects: readonly string[]; readonly closes: boolean;
};

/** How a part names itself in a prompt's ID: a language key, a quoted literal, or the computing source. */
export function partId(part: PromptPart): string {
  return part.kind === "language" ? part.key : part.kind === "literal" ? JSON.stringify(part.text) : part.source;
}

/** A token range as source: tokens joined, with a space only between two words, literals by their value. */
function sourceOf(tokens: readonly Token[]): string {
  let text = "";
  tokens.forEach((token, index) => {
    if (index > 0 && token.kind !== "punct" && tokens[index - 1]!.kind !== "punct") text += " ";
    text += token.kind === "literal" && token.value !== undefined ? JSON.stringify(token.value) : token.text;
  });
  return text;
}

/** The index of the `)` that closes the `(` at `open`, or -1. */
function closeOf(tokens: readonly Token[], open: number): number {
  let depth = 0;
  for (let index = open; index < tokens.length; index++) {
    if (tokens[index]!.text === "(") depth++;
    else if (tokens[index]!.text === ")" && --depth === 0) return index;
  }
  return -1;
}

const languagePrefix: readonly string[] = ["LanguageManager", ".", "Instance", "."];

/**
 * The key token of the language string an operand reads: `[LanguageManager.Instance.]GetString("<key>")`, optionally
 * followed by `.Replace(…)` calls, which fill the string's placeholders.
 */
function languageKey(tokens: readonly Token[]): Token | null {
  const prefixed = languagePrefix.every((text, index) => tokens[index]?.text === text);
  const at = prefixed ? languagePrefix.length : 0;
  if (tokens[at]?.text !== "GetString" || tokens[at + 1]?.text !== "(" || tokens[at + 3]?.text !== ")") return null;
  const key = tokens[at + 2]!;
  if (key.kind !== "literal" || key.value === undefined) return null;
  for (let index = at + 4; index < tokens.length;) {
    if (tokens[index]?.text !== "." || tokens[index + 1]?.text !== "Replace" || tokens[index + 2]?.text !== "(") return null;
    const close = closeOf(tokens, index + 2);
    if (close < 0) return null;
    index = close + 1;
  }
  return key;
}

/** The operands of an expression's top-level `+`. */
function operands(tokens: readonly Token[]): Token[][] {
  const found: Token[][] = [[]];
  let depth = 0;
  for (const token of tokens) {
    if (token.text === "(" || token.text === "[" || token.text === "{") depth++;
    else if (token.text === ")" || token.text === "]" || token.text === "}") depth--;
    else if (token.text === "+" && depth === 0) {
      found.push([]);
      continue;
    }
    found[found.length - 1]!.push(token);
  }
  return found;
}

/** An expression without the parentheses that enclose all of it. */
function unwrapped(tokens: readonly Token[]): readonly Token[] {
  let current = tokens;
  while (current.length >= 2 && current[0]!.text === "(" && closeOf(current, 0) === current.length - 1) current = current.slice(1, -1);
  return current;
}

/** The text argument of a `MessageBox.Show` call: its first argument, or its second after an owner window `this`. */
function messageBoxText(call: Call): readonly Token[] | null {
  if (call.constructs || call.name !== "Show" || call.receiver[call.receiver.length - 1] !== "MessageBox") return null;
  const [first, second] = call.args;
  if (first === undefined) return null;
  return first.length === 1 && first[0]!.text === "this" && second !== undefined ? second : first;
}

type Edge = { readonly caller: CodeMethod; readonly call: Call };

function ordinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** The methods of the app's sources by name and by class, with what each body does. */
export class CodeIndex {
  private readonly byName = new Map<string, CodeMethod[]>();
  private readonly byClass = new Map<string, Map<string, CodeMethod[]>>();
  private readonly fields = new Map<string, Map<string, string>>();
  private readonly bases = new Map<string, string[]>();
  private readonly facts = new Map<CodeMethod, BodyFacts>();
  /** The events the app's classes declare, each with the methods the code subscribes to it. */
  private readonly subscribers = new Map<string, Set<CodeMethod>>();
  /** Classes that set `IsMdiContainer = true`: the main form. */
  readonly mainForms = new Set<string>();
  /** Classes whose instances the code gives an `MdiParent`. */
  readonly mdiChildren = new Set<string>();
  private readonly reaches = new Map<ReadonlySet<string>, Map<string, Reach>>();

  constructor(readonly files: readonly CodeFile[]) {
    const events = new Set<string>();
    for (const file of files) {
      for (const item of file.classes) {
        const fields = this.fields.get(item.name) ?? new Map<string, string>();
        for (const [name, type] of item.fields) fields.set(name, type);
        this.fields.set(item.name, fields);
        if (item.bases.length > 0 && !this.bases.has(item.name)) this.bases.set(item.name, [...item.bases]);
        for (const event of item.events) events.add(event);
      }
      for (const method of file.methods) {
        const named = this.byName.get(method.name) ?? [];
        named.push(method);
        this.byName.set(method.name, named);
        const inClass = this.byClass.get(method.className) ?? new Map<string, CodeMethod[]>();
        inClass.set(method.name, [...(inClass.get(method.name) ?? []), method]);
        this.byClass.set(method.className, inClass);
        const facts = bodyFacts(method);
        this.facts.set(method, facts);
        if (facts.mdiContainer) this.mainForms.add(method.className);
        for (const variable of facts.mdiParentSet) for (const type of facts.locals.get(variable)?.types ?? []) this.mdiChildren.add(type);
      }
    }
    for (const [method, facts] of this.facts) {
      for (const subscription of facts.subscriptions) {
        if (!events.has(subscription.event)) continue;
        const own = this.methodsOf(method.className, subscription.method);
        const targets = own.length > 0 ? own : this.byName.get(subscription.method) ?? [];
        const known = this.subscribers.get(subscription.event) ?? new Set<CodeMethod>();
        for (const target of targets) known.add(target);
        this.subscribers.set(subscription.event, known);
      }
    }
  }

  /** The type a declared type resolves to outside the app's sources: the first base, followed through the app's classes. */
  formsType(type: string): string {
    let current = type.slice(type.lastIndexOf(".") + 1).replace(/<.*$/, "");
    const seen = new Set<string>();
    while (!seen.has(current)) {
      seen.add(current);
      const base = this.bases.get(current)?.[0];
      if (base === undefined) break;
      current = base;
    }
    return current;
  }

  /** The methods named `name` of a class, from all its partial files. */
  methodsOf(className: string, name: string): readonly CodeMethod[] {
    return this.byClass.get(className)?.get(name) ?? [];
  }

  /** What the bodies of a class's methods in one file do. */
  factsIn(className: string, file: string): BodyFacts[] {
    return [...this.facts].filter(([method]) => method.className === className && method.file === file).map(([, facts]) => facts);
  }

  /** The types the bodies of a class's methods create with `new`, from all its partial files. */
  createdBy(className: string): Set<string> {
    const created = new Set<string>();
    for (const [method, facts] of this.facts) if (method.className === className) for (const name of facts.creates) created.add(name);
    return created;
  }

  /**
   * The methods a call may run, resolved by name: a constructor call runs the type's constructors; a call without a
   * receiver or on `this` or `base` runs the calling class's methods of that name, else every class's; any other call runs
   * every class's. Raising an event the app declares (`Event(…)` or `Event?.Invoke(…)`) also runs its subscribers.
   */
  private resolve(caller: CodeMethod, call: Call): readonly CodeMethod[] {
    if (call.constructs) return this.methodsOf(call.name, call.name);
    if (call.name === layoutMethod) return [];
    const own = call.receiver.length === 0 || (call.receiver.length === 1 && ownReceivers.has(call.receiver[0]!)) ? this.methodsOf(caller.className, call.name) : [];
    const methods = own.length > 0 ? own : this.byName.get(call.name) ?? [];
    const raised = call.name === "Invoke" && call.receiver.length > 0 ? call.receiver[call.receiver.length - 1]! : call.name;
    const subscribed = this.subscribers.get(raised);
    return subscribed === undefined ? methods : [...methods, ...subscribed];
  }

  /**
   * The texts an expression of a method may be. A parameter alone is each argument that the reached calls into the method
   * pass for it (none through a call that passes it back, which only repeats its other texts), and itself when no call passes
   * it (a handler's own parameters). Another name alone is each expression the method assigns to it (`<name> = …;`), when it
   * assigns one. Any other expression is its `+` operands, each a string literal, a language string (see `languageKey`) or a
   * computed part, adjacent computed parts joined.
   */
  private promptTexts(method: CodeMethod, expression: readonly Token[], callers: ReadonlyMap<CodeMethod, readonly Edge[]>, seen: ReadonlySet<string>): PromptPart[][] {
    const tokens = unwrapped(expression);
    const position = tokens.length === 1 && tokens[0]!.kind === "ident" ? this.facts.get(method)!.parameters.indexOf(tokens[0]!.text) : -1;
    if (position >= 0) {
      const key = `${method.file}:${method.line}:${method.name}:${position}`;
      // A parameter met again on the way back passes nothing new: its other callers give its texts.
      if (seen.has(key)) return [];
      const passed = (callers.get(method) ?? []).filter((edge) => edge.call.args[position] !== undefined);
      const texts = passed.flatMap((edge) => this.promptTexts(edge.caller, edge.call.args[position]!, callers, new Set([...seen, key])));
      if (texts.length > 0) return texts;
    }
    const assigned = position < 0 && tokens.length === 1 && tokens[0]!.kind === "ident" ? this.facts.get(method)!.assignments.get(tokens[0]!.text) : undefined;
    if (assigned !== undefined) {
      const key = `${method.file}:${method.line}:${method.name}:${tokens[0]!.text}`;
      if (seen.has(key)) return [];
      const texts = assigned.flatMap((value) => this.promptTexts(method, value, callers, new Set([...seen, key])));
      if (texts.length > 0) return texts;
    }
    const parts: PromptPart[] = [];
    for (const operand of operands(tokens).map(unwrapped)) {
      const key = languageKey(operand);
      const literal = operand.length === 1 && operand[0]!.kind === "literal" ? operand[0]!.value : undefined;
      const part: PromptPart = literal !== undefined
        ? { kind: "literal", text: literal }
        : key !== null
          ? { kind: "language", key: key.value!, method: `${method.className}.${method.name}`, file: method.file, line: key.line }
          : { kind: "computed", source: sourceOf(operand) };
      const last = parts[parts.length - 1];
      if (part.kind === "computed" && last?.kind === "computed") parts[parts.length - 1] = { kind: "computed", source: `${last.source} + ${part.source}` };
      else parts.push(part);
    }
    return [parts];
  }

  /** Whether a `Close` or `Dispose` call closes the main form, the form of a character (an MDI child) or one of the MDI children. */
  private closesForm(caller: CodeMethod, facts: BodyFacts, call: Call): boolean {
    const receiver = call.receiver;
    const forms = (type: string) => this.mainForms.has(type) || this.mdiChildren.has(type);
    // `base.Dispose(disposing)` is a Dispose override passing the call on, so of the calls on `base` only `Close` closes the form.
    if (receiver.length === 0 || (receiver.length === 1 && (receiver[0] === "this" || (receiver[0] === "base" && call.name === "Close")))) return forms(caller.className);
    if (receiver.some((token) => mdiSources.has(token))) return true;
    if (receiver.length !== 1) return false;
    const local = facts.locals.get(receiver[0]!);
    return local !== undefined && (local.mdiChild || [...local.types].some(forms));
  }

  /**
   * Whether a handler closes the instance it runs on: it, or a method of its class it calls without a receiver or on `this`
   * or `base`, sets the instance's `DialogResult` or calls `Close()` on it.
   */
  private closesItself(className: string, handler: string): boolean {
    const own = (call: Call) => !call.constructs && (call.receiver.length === 0 || (call.receiver.length === 1 && ownReceivers.has(call.receiver[0]!)));
    const queue = [...this.methodsOf(className, handler)];
    const visited = new Set<CodeMethod>(queue);
    for (let next = 0; next < queue.length; next++) {
      const facts = this.facts.get(queue[next]!)!;
      if (facts.setsDialogResult) return true;
      for (const call of facts.calls.filter(own)) {
        if (call.name === "Close") return true;
        if (call.name === layoutMethod) continue;
        for (const target of this.methodsOf(className, call.name)) {
          if (visited.has(target)) continue;
          visited.add(target);
          queue.push(target);
        }
      }
    }
    return false;
  }

  /**
   * Follows a handler's calls through every method of the app's sources they resolve to (see `resolve`), each read
   * once, and collects the form classes created (among `formClasses`), message boxes and effects of every body reached; and
   * whether the handler closes its own form (see `closesItself`).
   */
  reach(className: string, handler: string, formClasses: ReadonlySet<string>): Reach {
    const cache = this.reaches.get(formClasses) ?? new Map<string, Reach>();
    this.reaches.set(formClasses, cache);
    const key = `${className}.${handler}`;
    const known = cache.get(key);
    if (known !== undefined) return known;
    const start = this.methodsOf(className, handler);
    if (start.length === 0) throw new SetupError(`The code parser found no method ${handler} in the class ${className}.`);
    const visited = new Set<CodeMethod>(start);
    const queue = [...start];
    const opens = new Set<string>();
    const effects = new Set<string>();
    /** The reached calls into each method, with the method making them. */
    const callers = new Map<CodeMethod, Edge[]>();
    const shown: { readonly method: CodeMethod; readonly text: readonly Token[] }[] = [];
    for (let next = 0; next < queue.length; next++) {
      const method = queue[next]!;
      const facts = this.facts.get(method)!;
      const fields = this.fields.get(method.className);
      for (const created of facts.creates) if (formClasses.has(created)) opens.add(created);
      for (const name of facts.identifiers) {
        if (effectTypes.includes(name)) effects.add(name);
        const fieldType = fields?.get(name);
        if (fieldType !== undefined && effectTypes.includes(fieldType)) effects.add(fieldType);
      }
      for (const member of effectMembers) if (facts.memberAccesses.has(member)) effects.add(member);
      for (const call of facts.calls) {
        const text = messageBoxText(call);
        if (text !== null) shown.push({ method, text });
        if (!call.constructs && closingCalls.has(call.name) && this.closesForm(method, facts, call)) effects.add(call.name);
        for (const target of this.resolve(method, call)) {
          const into = callers.get(target) ?? [];
          into.push({ caller: method, call });
          callers.set(target, into);
          if (visited.has(target)) continue;
          visited.add(target);
          queue.push(target);
        }
      }
    }
    const prompts = new Map<string, readonly PromptPart[]>();
    for (const item of shown) {
      for (const parts of this.promptTexts(item.method, item.text, callers, new Set())) prompts.set(parts.map(partId).join(" + "), parts);
    }
    const result: Reach = {
      opens: [...opens].sort(ordinal), prompts: [...prompts].sort(([left], [right]) => ordinal(left, right)).map(([, parts]) => parts), effects: effectOrder.filter((effect) => effects.has(effect)), closes: this.closesItself(className, handler),
    };
    cache.set(key, result);
    return result;
  }
}
