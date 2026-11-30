import { SetupError } from "../host/setup-error.js";
import { bodyFacts, type BodyFacts, type Call, type CodeFile, type CodeMethod } from "./code-parser.js";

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
 * What a binding's handler reaches: the form classes it creates, whether it shows a message box, its effects, and whether
 * it closes its own form.
 */
export type Reach = { readonly opens: readonly string[]; readonly prompts: boolean; readonly effects: readonly string[]; readonly closes: boolean };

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
    let prompts = false;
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
      if (facts.memberAccesses.has("MessageBox.Show")) prompts = true;
      for (const call of facts.calls) {
        if (!call.constructs && closingCalls.has(call.name) && this.closesForm(method, facts, call)) effects.add(call.name);
        for (const target of this.resolve(method, call)) {
          if (visited.has(target)) continue;
          visited.add(target);
          queue.push(target);
        }
      }
    }
    const result: Reach = {
      opens: [...opens].sort(ordinal), prompts, effects: effectOrder.filter((effect) => effects.has(effect)), closes: this.closesItself(className, handler),
    };
    cache.set(key, result);
    return result;
  }
}
