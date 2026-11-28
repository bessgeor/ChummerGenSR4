import { SetupError } from "../host/setup-error.js";

/** A C# token: an identifier or keyword, a punctuator, or a literal (string, character or number) without its value. */
export type Token = { readonly kind: "ident" | "punct" | "literal"; readonly text: string; readonly line: number };

const punctuators = ["=>", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=", "|=", "&=", "^=", "&&", "||", "++", "--", "->", "::", "??", "?."];

function fail(path: string, line: number, message: string): never {
  throw new SetupError(`${path}:${line}: ${message}`);
}

/** Splits C# source into tokens, dropping comments, preprocessor lines and literal contents. */
export function tokenize(path: string, text: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let position = 0;
  let lineStart = true;
  const at = (offset = 0) => text[position + offset] ?? "";
  const advance = (count: number) => {
    for (let index = 0; index < count; index++) {
      if (text[position] === "\n") line++;
      position++;
    }
  };
  /** Skips a string body after its opening quote; verbatim strings double their quotes, others escape with a backslash. */
  const skipString = (verbatim: boolean, start: number) => {
    for (;;) {
      if (position >= text.length) fail(path, start, "a string is not closed.");
      const char = at();
      if (!verbatim && char === "\n") fail(path, start, "a string is not closed on its line.");
      if (!verbatim && char === "\\") {
        advance(2);
        continue;
      }
      if (char === '"') {
        if (verbatim && at(1) === '"') {
          advance(2);
          continue;
        }
        advance(1);
        return;
      }
      advance(1);
    }
  };
  while (position < text.length) {
    const char = at();
    if (char === "\n") {
      advance(1);
      lineStart = true;
      continue;
    }
    if (/\s/.test(char)) {
      advance(1);
      continue;
    }
    if (char === "#" && lineStart) {
      while (position < text.length && at() !== "\n") advance(1);
      continue;
    }
    lineStart = false;
    if (char === "/" && at(1) === "/") {
      while (position < text.length && at() !== "\n") advance(1);
      continue;
    }
    if (char === "/" && at(1) === "*") {
      const start = line;
      const end = text.indexOf("*/", position + 2);
      if (end < 0) fail(path, start, "a comment is not closed.");
      advance(end + 2 - position);
      continue;
    }
    const start = line;
    const prefix = /^(?:\$@|@\$|\$|@)?"/.exec(text.slice(position, position + 3));
    if (prefix !== null) {
      advance(prefix[0].length);
      skipString(prefix[0].includes("@"), start);
      tokens.push({ kind: "literal", text: '""', line: start });
      continue;
    }
    if (char === "'") {
      advance(1);
      while (position < text.length && at() !== "'") {
        if (at() === "\n") fail(path, start, "a character literal is not closed.");
        advance(at() === "\\" ? 2 : 1);
      }
      advance(1);
      tokens.push({ kind: "literal", text: "''", line: start });
      continue;
    }
    const word = /^@?[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(position, position + 256));
    if (word !== null) {
      advance(word[0].length);
      tokens.push({ kind: "ident", text: word[0].replace(/^@/, ""), line: start });
      continue;
    }
    const number = /^[0-9][0-9A-Za-z_.]*/.exec(text.slice(position, position + 64));
    if (number !== null) {
      advance(number[0].length);
      tokens.push({ kind: "literal", text: "0", line: start });
      continue;
    }
    const symbol = punctuators.find((item) => text.startsWith(item, position)) ?? char;
    advance(symbol.length);
    tokens.push({ kind: "punct", text: symbol, line: start });
  }
  return tokens;
}

/** Words that are followed by `(` without calling a method. */
const notCalls: ReadonlySet<string> = new Set([
  "if", "for", "foreach", "while", "switch", "catch", "using", "lock", "return", "typeof", "sizeof", "nameof", "default", "checked",
  "unchecked", "fixed", "when", "throw", "new", "base", "this", "await", "in", "is", "as", "else", "do", "case", "out", "ref", "params",
  "delegate", "operator", "get", "set", "where", "select", "from",
]);

/** A method (or constructor) of a class: its body is the token range `[bodyStart, bodyEnd)` of its file's tokens. */
export type CodeMethod = {
  readonly file: string;
  readonly className: string;
  readonly name: string;
  readonly line: number;
  readonly tokens: readonly Token[];
  readonly bodyStart: number;
  readonly bodyEnd: number;
};

/** A class declaration of a file: its name, the type names after its colon, and its fields with their type names. */
export type CodeClass = {
  readonly file: string;
  readonly name: string;
  readonly bases: readonly string[];
  /** Field name to the last segment of its declared type, for example `dlgSaveFile` to `SaveFileDialog`. */
  readonly fields: ReadonlyMap<string, string>;
};

export type CodeFile = { readonly path: string; readonly tokens: readonly Token[]; readonly classes: readonly CodeClass[]; readonly methods: readonly CodeMethod[] };

type Scope =
  | { readonly kind: "root" | "namespace" | "block" }
  | { readonly kind: "class"; readonly name: string; readonly bases: string[]; readonly fields: Map<string, string> }
  | { readonly kind: "method"; readonly className: string; readonly name: string; readonly line: number; readonly start: number };

const declarationKeywords: ReadonlySet<string> = new Set(["class", "struct", "interface"]);

/** The index of the token that closes the group opened at `open` (`(`, `[` or `<`), or -1. */
function closing(tokens: readonly Token[], open: number, end: number): number {
  const pairs: Record<string, string> = { "(": ")", "[": "]", "<": ">", "{": "}" };
  const opener = tokens[open]!.text;
  const closer = pairs[opener]!;
  let depth = 0;
  for (let index = open; index < end; index++) {
    const text = tokens[index]!.text;
    if (text === opener) depth++;
    else if (text === closer && --depth === 0) return index;
    else if (opener === "<" && (text === ";" || text === "{" || text === "(")) return -1;
  }
  return -1;
}

/** The method name a member header declares (`... Name(` or `... Name<T>(`), or null when it is not a method header. */
function methodName(header: readonly Token[]): { readonly name: string; readonly line: number } | null {
  for (let index = 0; index < header.length; index++) {
    const token = header[index]!;
    if (token.text === "[") {
      const end = closing(header, index, header.length);
      if (end < 0) return null;
      index = end;
      continue;
    }
    if (token.text === "=" || token.text === "=>") return null;
    if (token.text !== "(") continue;
    let before = index - 1;
    if (header[before]?.text === ">") {
      let depth = 0;
      for (; before >= 0; before--) {
        const text = header[before]!.text;
        if (text === ">") depth++;
        else if (text === "<" && --depth === 0) break;
      }
      before--;
    }
    const name = header[before];
    if (name === undefined || name.kind !== "ident" || notCalls.has(name.text)) return null;
    return { name: name.text, line: name.line };
  }
  return null;
}

/** The fields a member header ending with `;` declares: `Type name [= …] [, name2 …]`. */
function fieldsOf(header: readonly Token[]): Array<[string, string]> {
  if (header.some((token) => token.text === "(" ) && !header.some((token) => token.text === "=")) return [];
  const declared: Array<[string, string]> = [];
  let depth = 0;
  let segment: Token[] = [];
  let type: string | null = null;
  const take = () => {
    const assign = segment.findIndex((token) => token.text === "=");
    const left = assign < 0 ? segment : segment.slice(0, assign);
    const name = left[left.length - 1];
    if (name?.kind === "ident") {
      if (type === null) {
        const typeToken = [...left.slice(0, -1)].reverse().find((token) => token.kind === "ident");
        type = typeToken?.text ?? null;
      }
      if (type !== null) declared.push([name.text, type]);
    }
    segment = [];
  };
  for (const token of header) {
    if (token.text === "(" || token.text === "[" || token.text === "{" || token.text === "<") depth++;
    else if (token.text === ")" || token.text === "]" || token.text === "}" || token.text === ">") depth--;
    if (token.text === "," && depth === 0) take();
    else segment.push(token);
  }
  take();
  return declared;
}

/** The type names after a class header's colon, up to `where`, each as its last segment without type arguments. */
function basesOf(header: readonly Token[], nameIndex: number): string[] {
  const colon = header.findIndex((token, index) => index > nameIndex && token.text === ":");
  if (colon < 0) return [];
  const bases: string[] = [];
  let depth = 0;
  let last: string | null = null;
  for (const token of header.slice(colon + 1)) {
    if (token.text === "where" && depth === 0) break;
    if (token.text === "<") depth++;
    else if (token.text === ">") depth--;
    else if (depth === 0 && token.text === ",") {
      if (last !== null) bases.push(last);
      last = null;
    } else if (depth === 0 && token.kind === "ident") last = token.text;
  }
  if (last !== null) bases.push(last);
  return bases;
}

/**
 * Parses a C# file into its classes (with their fields and base types) and its methods with their bodies. Members it
 * does not read as methods (properties, accessors, initializers) are skipped; an unbalanced brace fails the file.
 */
export function parseCodeFile(path: string, text: string): CodeFile {
  const tokens = tokenize(path, text);
  const classes: CodeClass[] = [];
  const methods: CodeMethod[] = [];
  const stack: Scope[] = [{ kind: "root" }];
  let headerStart = 0;
  /** An expression-bodied method's start, and the depth of the brackets inside it. */
  let expression: { readonly scope: Extract<Scope, { kind: "class" }>; readonly name: string; readonly line: number; readonly start: number; depth: number } | null = null;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    const top = stack[stack.length - 1]!;
    if (expression !== null) {
      if (token.text === "(" || token.text === "[" || token.text === "{") expression.depth++;
      else if (token.text === ")" || token.text === "]" || token.text === "}") expression.depth--;
      else if (token.text === ";" && expression.depth === 0) {
        methods.push({ file: path, className: expression.scope.name, name: expression.name, line: expression.line, tokens, bodyStart: expression.start, bodyEnd: index });
        expression = null;
        headerStart = index + 1;
      }
      continue;
    }
    const memberLevel = top.kind === "root" || top.kind === "namespace" || top.kind === "class";
    if (memberLevel && token.text === "=>" && top.kind === "class") {
      const header = tokens.slice(headerStart, index);
      const method = methodName(header);
      if (method !== null) {
        expression = { scope: top, name: method.name, line: method.line, start: index + 1, depth: 0 };
        continue;
      }
    }
    if (token.text === "{") {
      if (!memberLevel) {
        stack.push({ kind: "block" });
        continue;
      }
      const header = tokens.slice(headerStart, index);
      const keyword = header.findIndex((item) => item.kind === "ident" && declarationKeywords.has(item.text));
      if (keyword >= 0 && header[keyword + 1]?.kind === "ident") {
        const scope = { kind: "class" as const, name: header[keyword + 1]!.text, bases: basesOf(header, keyword + 1), fields: new Map<string, string>() };
        classes.push({ file: path, name: scope.name, bases: scope.bases, fields: scope.fields });
        stack.push(scope);
      } else if (header.some((item) => item.text === "namespace")) {
        stack.push({ kind: "namespace" });
      } else {
        const method = top.kind === "class" && !header.some((item) => item.text === "enum") ? methodName(header) : null;
        stack.push(method === null || top.kind !== "class" ? { kind: "block" } : { kind: "method", className: top.name, name: method.name, line: method.line, start: index + 1 });
      }
      headerStart = index + 1;
      continue;
    }
    if (token.text === "}") {
      const closed = stack.pop();
      if (closed === undefined || closed.kind === "root") fail(path, token.line, "a closing brace has no opening brace.");
      if (closed.kind === "method") methods.push({ file: path, className: closed.className, name: closed.name, line: closed.line, tokens, bodyStart: closed.start, bodyEnd: index });
      const now = stack[stack.length - 1]!;
      if (now.kind === "root" || now.kind === "namespace" || now.kind === "class") headerStart = index + 1;
      continue;
    }
    if (token.text === ";" && memberLevel) {
      if (top.kind === "class") for (const [name, type] of fieldsOf(tokens.slice(headerStart, index))) top.fields.set(name, type);
      headerStart = index + 1;
    }
  }
  if (stack.length !== 1) fail(path, tokens[tokens.length - 1]?.line ?? 1, "a brace is not closed.");
  return { path, tokens, classes, methods };
}

/** A method call in a body: the method's name and the tokens of the receiver before its dot (empty without one). */
export type Call = { readonly name: string; readonly receiver: readonly string[]; readonly line: number };

/** The receiver chain before the token at `dot` (a `.` or `?.`): identifiers, dots, and bracketed or parenthesized groups. */
function receiverBefore(tokens: readonly Token[], dot: number, start: number): string[] {
  const chain: string[] = [];
  let index = dot - 1;
  while (index >= start) {
    const token = tokens[index]!;
    if (token.text === ")" || token.text === "]") {
      const opener = token.text === ")" ? "(" : "[";
      let depth = 0;
      let open = index;
      for (; open >= start; open--) {
        if (tokens[open]!.text === token.text) depth++;
        else if (tokens[open]!.text === opener && --depth === 0) break;
      }
      chain.unshift(...tokens.slice(Math.max(open, start), index + 1).map((item) => item.text));
      index = open - 1;
      if (tokens[index]?.kind === "ident") {
        chain.unshift(tokens[index]!.text);
        index--;
      }
    } else if (token.kind === "ident" || token.kind === "literal") {
      chain.unshift(token.text);
      index--;
    } else break;
    if (index >= start && (tokens[index]!.text === "." || tokens[index]!.text === "?.")) {
      chain.unshift(tokens[index]!.text);
      index--;
    } else break;
  }
  return chain;
}

/** Whether the identifier at `index` ends a qualified name that follows `new`. */
function isCreated(tokens: readonly Token[], index: number, start: number): boolean {
  let before = index - 1;
  while (before - 1 >= start && tokens[before]!.text === "." && tokens[before - 1]!.kind === "ident") before -= 2;
  return before >= start && tokens[before]!.text === "new";
}

/** What a method body does that the inventory follows: the calls, the types it creates, and every identifier it names. */
export type BodyFacts = {
  readonly calls: readonly Call[];
  /** The last segment of each type created with `new <Type>`. */
  readonly creates: ReadonlySet<string>;
  readonly identifiers: ReadonlySet<string>;
  /** `<name>.<member>` for each member access on an identifier, also inside a qualified name, for example `MessageBox.Show`. */
  readonly memberAccesses: ReadonlySet<string>;
  /** Local variables and parameters with the type they are declared with and whether they come from the MDI children. */
  readonly locals: ReadonlyMap<string, { readonly type: string; readonly mdiChild: boolean }>;
  /** The variables whose `MdiParent` the body sets. */
  readonly mdiParentSet: ReadonlySet<string>;
  /** Whether the body sets `IsMdiContainer` to `true`. */
  readonly mdiContainer: boolean;
  /**
   * The right-hand identifiers of `<expression>.ContextMenuStrip = [this.]<name>`, with the expression's root identifier
   * (after `this.`) and whether the expression is that identifier alone.
   */
  readonly menuAssignments: ReadonlyArray<{ readonly root: string; readonly bare: boolean; readonly menu: string; readonly line: number }>;
};

const mdiSources: ReadonlySet<string> = new Set(["MdiChildren", "ActiveMdiChild"]);

/** Reads a method's body; the method's header (from the token after the previous member) gives its parameters. */
export function bodyFacts(method: CodeMethod): BodyFacts {
  const { tokens, bodyStart: start, bodyEnd: end } = method;
  const calls: Call[] = [];
  const creates = new Set<string>();
  const identifiers = new Set<string>();
  const memberAccesses = new Set<string>();
  const locals = new Map<string, { type: string; mdiChild: boolean }>();
  const mdiParentSet = new Set<string>();
  const menuAssignments: Array<{ root: string; bare: boolean; menu: string; line: number }> = [];
  let mdiContainer = false;
  // The parameters: the parenthesized list that ends the header before the body.
  let close = start - 1;
  while (close >= 0 && tokens[close]!.text !== ")" && tokens[close]!.text !== ";" && tokens[close]!.text !== "}") close--;
  if (close >= 0 && tokens[close]!.text === ")") {
    let depth = 0;
    let open = close;
    for (; open >= 0; open--) {
      if (tokens[open]!.text === ")") depth++;
      else if (tokens[open]!.text === "(" && --depth === 0) break;
    }
    for (let index = open + 1; index < close; index++) {
      const token = tokens[index]!;
      const next = tokens[index + 1]?.text;
      if (token.kind === "ident" && tokens[index - 1]?.kind === "ident" && (next === "," || next === ")" || next === "=")) {
        locals.set(token.text, { type: tokens[index - 1]!.text, mdiChild: false });
      }
    }
  }
  for (let index = start; index < end; index++) {
    const token = tokens[index]!;
    if (token.kind !== "ident") continue;
    identifiers.add(token.text);
    const next = tokens[index + 1];
    const previous = index > start ? tokens[index - 1] : undefined;
    if (next?.text === "." && tokens[index + 2]?.kind === "ident") {
      memberAccesses.add(`${token.text}.${tokens[index + 2]!.text}`);
    }
    if (previous?.kind === "ident" && !notCalls.has(previous.text) && (next?.text === "=" || next?.text === ";" || next?.text === "in")) {
      const source = next.text === "=" || next.text === "in" ? tokens.slice(index + 2, index + 5).map((item) => item.text) : [];
      const fromMdi = (source[0] === "this" && source[1] === "." ? source[2] : source[0]) ?? "";
      locals.set(token.text, { type: previous.text, mdiChild: mdiSources.has(fromMdi) });
    }
    if (token.text === "MdiParent" && next?.text === "=" && previous?.text === "." && tokens[index - 2]?.kind === "ident" && tokens[index - 3]?.text !== ".") {
      mdiParentSet.add(tokens[index - 2]!.text);
    }
    if (token.text === "IsMdiContainer" && next?.text === "=" && tokens[index + 2]?.text === "true") mdiContainer = true;
    if (token.text === "ContextMenuStrip" && next?.text === "=" && previous?.text === ".") {
      let value = index + 2;
      if (tokens[value]?.text === "this" && tokens[value + 1]?.text === ".") value += 2;
      const menu = tokens[value];
      if (menu?.kind === "ident" && tokens[value + 1]?.text === ";") {
        const chain = receiverBefore(tokens, index - 1, start);
        const rest = chain[0] === "this" && chain[1] === "." ? chain.slice(2) : chain;
        menuAssignments.push({ root: rest[0] ?? "this", bare: rest.length === 1, menu: menu.text, line: token.line });
      }
    }
    if (isCreated(tokens, index, start)) {
      if (next?.kind !== "punct" || next.text !== ".") creates.add(token.text);
      continue;
    }
    if (next?.text !== "(" || notCalls.has(token.text)) continue;
    const receiver = previous !== undefined && (previous.text === "." || previous.text === "?.") ? receiverBefore(tokens, index - 1, start) : [];
    calls.push({ name: token.text, receiver, line: token.line });
  }
  return { calls, creates, identifiers, memberAccesses, locals, mdiParentSet, mdiContainer, menuAssignments };
}
