import { adapter } from "../adapter.js";
import { SetupError } from "../host/setup-error.js";
import { bodyFacts, type BodyFacts, type Call, type CodeFile, type CodeMethod, type Token } from "./code-parser.js";

/** Types whose use opens a window or a connection outside the app's forms under test. */
const effectTypes: readonly string[] = [
  "OpenFileDialog", "SaveFileDialog", "FolderBrowserDialog", "PrintDocument", "PrintPreviewDialog", ...adapter.outsideWindows, "HttpWebRequest", "WebClient", "HttpClient",
];
/** Static calls that start another program or end the app. */
const effectMembers: readonly string[] = ["Process.Start", "Application.Exit"];
/** Every effect in the order a reason lists them. */
export const effectOrder: readonly string[] = [
  "OpenFileDialog", "SaveFileDialog", "FolderBrowserDialog", "Process.Start", "PrintDocument", "PrintPreviewDialog", ...adapter.outsideWindows,
  "HttpWebRequest", "WebClient", "HttpClient", "Application.Exit", "Close", "Dispose",
];
const closingCalls: ReadonlySet<string> = new Set(["Close", "Dispose"]);
const mdiSources: ReadonlySet<string> = new Set(["MdiChildren", "ActiveMdiChild"]);
/** Receivers that name the calling instance, whose own methods a call resolves to first. */
export const ownReceivers: ReadonlySet<string> = new Set(["this", "base"]);
/** The designer's layout method: it creates the form's controls and components, and showing none of them is an effect. */
const layoutMethod = "InitializeComponent";

/** A language string a message box text reads, by its key, with the method and line that name it. */
export type LanguagePart = { readonly kind: "language"; readonly key: string; readonly method: string; readonly file: string; readonly line: number };

/**
 * One part of the text a message box shows: a language string, literal text, a part the code computes, by its source, or
 * whatever the code adds to a name with `+=`, with the language strings those additions read.
 */
export type PromptPart =
  | LanguagePart
  | { readonly kind: "literal"; readonly text: string }
  | { readonly kind: "computed"; readonly source: string }
  | { readonly kind: "appended"; readonly strings: readonly LanguagePart[] };

/**
 * A message box text a handler's code can show, as its parts; `ambiguous` when the code reaches it only through a call by
 * a name that several classes define.
 */
export type ReachedPrompt = { readonly parts: readonly PromptPart[]; readonly ambiguous: boolean };

/**
 * What a binding's handler reaches: the form classes it creates, the texts of the message boxes it shows (by their ID),
 * its effects, and whether it closes its own form.
 */
export type Reach = {
  readonly opens: readonly string[]; readonly prompts: readonly ReachedPrompt[]; readonly effects: readonly string[]; readonly closes: boolean;
};

/** How a part names itself in a prompt's ID: a language key, a quoted literal, the computing source, or `…` for additions. */
export function partId(part: PromptPart): string {
  switch (part.kind) {
    case "language": return part.key;
    case "literal": return JSON.stringify(part.text);
    case "computed": return part.source;
    case "appended": return "…";
  }
}

/** The strings with those of `more` whose key none of them has. */
function joined(strings: readonly LanguagePart[], more: readonly LanguagePart[]): readonly LanguagePart[] {
  const keys = new Set(strings.map((item) => item.key));
  const missing = more.filter((item) => !keys.has(item.key));
  return missing.length === 0 ? strings : [...strings, ...missing];
}

/** A text with what is added to it; additions to a text that has some already are one. */
function withAdditions(parts: readonly PromptPart[], strings: readonly LanguagePart[]): readonly PromptPart[] {
  const last = parts[parts.length - 1];
  if (last?.kind !== "appended") return [...parts, { kind: "appended", strings }];
  return [...parts.slice(0, -1), { kind: "appended", strings: joined(last.strings, strings) }];
}

/**
 * Adds a text to the texts by their ID. A text the map holds already takes the language strings that the other's additions
 * read. Returns whether the map changed.
 */
function addText(texts: Map<string, readonly PromptPart[]>, parts: readonly PromptPart[]): boolean {
  const id = parts.map(partId).join(" + ");
  const known = texts.get(id);
  if (known === undefined) {
    texts.set(id, parts);
    return true;
  }
  const [held, added] = [known[known.length - 1], parts[parts.length - 1]];
  if (held?.kind !== "appended" || added?.kind !== "appended") return false;
  const strings = joined(held.strings, added.strings);
  if (strings === held.strings) return false;
  texts.set(id, [...known.slice(0, -1), { kind: "appended", strings }]);
  return true;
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

const languagePrefix: readonly string[] = adapter.languageCall.receiver.split(".").flatMap((part) => [part, "."]);

/**
 * The key token of the language string an operand reads: `[<receiver>.]<method>("<key>")` of the adapter's `languageCall`, optionally
 * followed by `.Replace(…)` calls (see `unreplaced`).
 */
function languageKey(operand: readonly Token[]): Token | null {
  const tokens = unreplaced(operand);
  const prefixed = languagePrefix.every((text, index) => tokens[index]?.text === text);
  const at = prefixed ? languagePrefix.length : 0;
  if (tokens.length !== at + 4 || tokens[at]!.text !== adapter.languageCall.method || tokens[at + 1]!.text !== "(" || tokens[at + 3]!.text !== ")") return null;
  const key = tokens[at + 2]!;
  return key.kind === "literal" && key.value !== undefined ? key : null;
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

/** An expression without the `.Replace(…)` calls that end it, which fill the placeholders of the text before them. */
function unreplaced(tokens: readonly Token[]): readonly Token[] {
  const current = unwrapped(tokens);
  for (let index = 1; index + 2 < current.length; index++) {
    if (current[index]!.text !== "." || current[index + 1]!.text !== "Replace" || current[index + 2]!.text !== "(") continue;
    // The call whose `)` ends the expression is the last one, outside every other bracket.
    if (closeOf(current, index + 2) === current.length - 1) return unreplaced(current.slice(0, index));
  }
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

/** The methods a call may run, and those of them that no other class's method of the same name could stand for. */
type Resolved = { readonly all: readonly CodeMethod[]; readonly unambiguous: readonly CodeMethod[] };

/** The methods a walk reached, in the order it found them, with the calls it followed into each. */
type Walk = { readonly methods: readonly CodeMethod[]; readonly callers: ReadonlyMap<CodeMethod, readonly Edge[]> };

/** An expression of a method that a message box text comes from. */
type TextSource = { readonly method: CodeMethod; readonly expression: readonly Token[] };

/** A name of a method that a message box text passes through: where it takes its texts from, what is added to them, and the texts. */
type TextName = {
  readonly from: (TextName | readonly PromptPart[])[];
  readonly added: readonly LanguagePart[] | null;
  readonly texts: Map<string, readonly PromptPart[]>;
};

function isParts(from: TextName | readonly PromptPart[]): from is readonly PromptPart[] {
  return Array.isArray(from);
}

/** The parts of an expression: its `+` operands, each a string literal, a language string (see `languageKey`) or a computed part, adjacent computed parts joined. */
function partsOf(method: CodeMethod, expression: readonly Token[]): PromptPart[] {
  const parts: PromptPart[] = [];
  for (const operand of operands(unwrapped(expression)).map(unwrapped)) {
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
  return parts;
}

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
   * every class's. Raising an event the app declares (`Event(…)` or `Event?.Invoke(…)`) also runs its subscribers. Methods
   * found by a name that several classes define are ambiguous, as the call runs one of those classes' at most.
   */
  private resolve(caller: CodeMethod, call: Call): Resolved {
    if (call.constructs) {
      const constructors = this.methodsOf(call.name, call.name);
      return { all: constructors, unambiguous: constructors };
    }
    if (call.name === layoutMethod) return { all: [], unambiguous: [] };
    const own = call.receiver.length === 0 || (call.receiver.length === 1 && ownReceivers.has(call.receiver[0]!)) ? this.methodsOf(caller.className, call.name) : [];
    const methods = own.length > 0 ? own : this.byName.get(call.name) ?? [];
    const sure = new Set(methods.map((method) => method.className)).size === 1 ? methods : [];
    const raised = call.name === "Invoke" && call.receiver.length > 0 ? call.receiver[call.receiver.length - 1]! : call.name;
    const subscribed = [...this.subscribers.get(raised) ?? []];
    return { all: [...methods, ...subscribed], unambiguous: [...sure, ...subscribed] };
  }

  /** The methods reached from `start`, each once, following of each call the methods `follow` names. */
  private walk(start: readonly CodeMethod[], follow: keyof Resolved): Walk {
    const visited = new Set<CodeMethod>(start);
    const methods = [...start];
    const callers = new Map<CodeMethod, Edge[]>();
    for (let next = 0; next < methods.length; next++) {
      const method = methods[next]!;
      for (const call of this.facts.get(method)!.calls) {
        for (const target of this.resolve(method, call)[follow]) {
          const into = callers.get(target) ?? [];
          into.push({ caller: method, call });
          callers.set(target, into);
          if (visited.has(target)) continue;
          visited.add(target);
          methods.push(target);
        }
      }
    }
    return { methods, callers };
  }

  /**
   * The texts an expression of a method may be. A parameter alone is each argument that the walked calls into the method
   * pass for it; another name alone is each expression the method assigns to it (`<name> = …;`); and each takes what the
   * method adds to that name with `+=`. A name stays that name under `.Replace(…)` calls (see `unreplaced`). A name that
   * nothing is passed or assigned to, such as a handler's own parameter, and any other expression are their own parts (see
   * `partsOf`). Each name of a method is read once, and the texts pass from name to name until none is new.
   */
  private promptTexts(root: TextSource, callers: Walk["callers"]): (readonly PromptPart[])[] {
    const names = new Map<CodeMethod, Map<string, TextName>>();
    const read = ({ method, expression }: TextSource): TextName | readonly PromptPart[] => {
      const tokens = unreplaced(expression);
      if (tokens.length !== 1 || tokens[0]!.kind !== "ident") return partsOf(method, expression);
      const text = tokens[0]!.text;
      const inMethod = names.get(method) ?? new Map<string, TextName>();
      names.set(method, inMethod);
      const known = inMethod.get(text);
      if (known !== undefined) return known;
      const facts = this.facts.get(method)!;
      const position = facts.parameters.indexOf(text);
      const sources: readonly TextSource[] = position < 0
        ? (facts.assignments.get(text) ?? []).map((value) => ({ method, expression: value }))
        : (callers.get(method) ?? []).flatMap((edge) => (edge.call.args[position] === undefined ? [] : [{ method: edge.caller, expression: edge.call.args[position]! }]));
      const appends = facts.appends.get(text);
      if (sources.length === 0 && appends === undefined) return partsOf(method, expression);
      const added = appends === undefined ? null : appends.flatMap((value) => partsOf(method, value)).filter((part) => part.kind === "language");
      const name: TextName = { from: [], added, texts: new Map() };
      // Known before its sources are read, so that a name met again on the way back is not read again.
      inMethod.set(text, name);
      name.from.push(...(sources.length === 0 ? [partsOf(method, expression)] : sources.map(read)));
      return name;
    };
    const first = read(root);
    if (isParts(first)) return [first];
    const all = [...names.values()].flatMap((inMethod) => [...inMethod.values()]);
    for (let changed = true; changed;) {
      changed = false;
      for (const name of all) {
        for (const from of name.from) {
          for (const parts of isParts(from) ? [from] : [...from.texts.values()]) {
            if (addText(name.texts, name.added === null ? parts : withAdditions(parts, name.added))) changed = true;
          }
        }
      }
    }
    // Names that only pass each other on have no text but the name itself.
    return first.texts.size > 0 ? [...first.texts.values()] : [partsOf(root.method, root.expression)];
  }

  /** The texts of the message boxes the walked methods show, by their ID. */
  private promptsOf(walk: Walk): Map<string, readonly PromptPart[]> {
    const prompts = new Map<string, readonly PromptPart[]>();
    for (const method of walk.methods) {
      for (const call of this.facts.get(method)!.calls) {
        const text = messageBoxText(call);
        if (text === null) continue;
        for (const parts of this.promptTexts({ method, expression: text }, walk.callers)) addText(prompts, parts);
      }
    }
    return prompts;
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
    const opens = new Set<string>();
    const effects = new Set<string>();
    const reached = this.walk(start, "all");
    for (const method of reached.methods) {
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
        if (!call.constructs && closingCalls.has(call.name) && this.closesForm(method, facts, call)) effects.add(call.name);
      }
    }
    const unambiguous = this.promptsOf(this.walk(start, "unambiguous"));
    const prompts = [...this.promptsOf(reached)].sort(([left], [right]) => ordinal(left, right))
      .map(([id, parts]): ReachedPrompt => ({ parts, ambiguous: !unambiguous.has(id) }));
    const result: Reach = {
      opens: [...opens].sort(ordinal), prompts, effects: effectOrder.filter((effect) => effects.has(effect)), closes: this.closesItself(className, handler),
    };
    cache.set(key, result);
    return result;
  }
}
