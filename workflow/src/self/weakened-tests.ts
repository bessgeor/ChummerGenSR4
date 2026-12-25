import ts from "typescript";

/** A test case: how it is told apart, and what it checks. */
type Case = { readonly name: string; /** Assertions, and rows of data given to it. */ readonly checks: number; /** Ways out of it before its end. */ readonly returns: number; /** What an assertion may stand behind. */ readonly branches: number };
type Tests = { readonly cases: readonly Case[]; readonly checks: number; /** Elements of its lists, from which cases take their data. */ readonly rows: number; /** Parts that are skipped or compiled only sometimes. */ readonly skips: number };

const assertions = new Set("equal deepEqual deepStrictEqual strictEqual notEqual notStrictEqual ok match doesNotMatch throws rejects doesNotThrow doesNotReject".split(" "));

/** The cases of a TypeScript test file, or its assertions when it only helps tests. */
function scriptTests(text: string): Tests {
  const source = ts.createSourceFile("test.ts", text, ts.ScriptTarget.Latest, true);
  const isAssertion = (node: ts.Node): boolean => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && assertions.has(node.expression.text)
    && node.arguments.some((argument) => ![ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NumericLiteral, ts.SyntaxKind.StringLiteral].includes(argument.kind));
  const count = (node: ts.Node, found: (node: ts.Node) => boolean, isInside: (node: ts.Node) => boolean = () => true): number => {
    let sum = 0;
    const visit = (child: ts.Node) => {
      if (found(child)) sum++;
      if (isInside(child)) ts.forEachChild(child, visit);
    };
    ts.forEachChild(node, visit);
    return sum;
  };
  const isBranch = (node: ts.Node) => ts.isIfStatement(node) || ts.isCatchClause(node) || ts.isConditionalExpression(node);
  let rows = 0;
  count(source, (node) => {
    if (ts.isArrayLiteralExpression(node)) rows += node.elements.length;
    return false;
  });
  const cases: Case[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && /^(?:test|it)$/.test(node.expression.text) && node.arguments.length > 1) {
      const body = node.arguments.at(-1)!;
      const ownReturns = count(body, ts.isReturnStatement, (child) => !ts.isFunctionLike(child));
      cases.push({ name: node.arguments[0]!.getText(source), checks: count(body, isAssertion), returns: ownReturns, branches: count(body, isBranch) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const skips = count(source, (node) => (ts.isPropertyAccessExpression(node) && /^(?:skip|only|todo)$/.test(node.name.text)) || (ts.isPropertyAssignment(node) && /^["']?(?:skip|only|todo)["']?$/.test(node.name.getText(source))));
  return { cases, checks: count(source, isAssertion), rows, skips };
}

/** C# without its comments, with every string and character emptied. */
const plainTool = (text: string) => text.replace(
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|\$*("{3,})[\s\S]*?\1|(?:\$@|@\$|@)"(?:[^"]|"")*"|\$?"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'/g,
  (found) => (found.startsWith("//") || found.startsWith("/*") ? " " : '""'),
);

const toolAssertion = /\bAssert\s*\.\s*\w+(?:<[^;(]*>)?\s*\((?!\s*(?:true|false)\s*[,)])/g;

/** The text from `at` to the end of the member that starts there: its block, or its expression. */
function member(text: string, at: number): string {
  let depth = 0;
  for (let index = at; index < text.length; index++) {
    const character = text[index];
    if (character === "{") depth++;
    else if (character === "}" && --depth === 0) return text.slice(at, index + 1);
    else if (character === ";" && depth === 0) return text.slice(at, index + 1);
  }
  return text.slice(at);
}

/** The cases of a C# test file. */
function toolTests(text: string): Tests {
  const plain = plainTool(text);
  const cases = [...plain.matchAll(/((?:\[[^\]]*(?:\[\][^\]]*)*\]\s*)+)((?:\w[\w<>\[\],.?]*\s+)+)(\w+)\s*\(/g)].filter((found) => /\b(?:Fact|Theory)\b/.test(found[1]!)).map((found) => {
    const body = member(plain, found.index + found[0].length);
    return { name: found[3]!, checks: (body.match(toolAssertion)?.length ?? 0) + (found[1]!.match(/\b(?:Inline|Member|Class)Data\b/g)?.length ?? 0), returns: body.match(/\breturn\b/g)?.length ?? 0, branches: body.match(/\b(?:if|catch)\b|\s\?\s/g)?.length ?? 0 };
  });
  const given = [...text.matchAll(/\bMemberData\s*\(\s*(?:nameof\s*\(\s*|")(\w+)/g)].map((found) => new RegExp(`\\b${found[1]}\\b(?=\\s*(?:=|\\{|\\())`).exec(plain)).flatMap((found) => (found === null ? [] : [member(plain, found.index)]));
  const rows = given.reduce((sum, data) => sum + (data.match(/,|\byield\b|\bAdd\b|\bnew\b/g)?.length ?? 0), 0);
  return { cases, checks: plain.match(toolAssertion)?.length ?? 0, rows, skips: plain.match(/\bSkip\w*\s*=|^\s*#if\b/gm)?.length ?? 0 };
}

/**
 * How a changed test file checks less than it did: a case that is gone, under another name or commented out, one with fewer
 * assertions or rows of data, a new condition or a new way out of it, or something that is skipped. Whether an assertion that changed still says the same is
 * for a reviewer.
 */
export function weakenedTests(path: string, before: string, after: string): string[] {
  const read = path.endsWith(".cs") ? toolTests : scriptTests;
  const [old, changed] = [read(before), read(after)];
  const left = [...changed.cases];
  const problems = old.cases.flatMap((item) => {
    const at = left.findIndex((other) => other.name === item.name);
    if (at < 0) return [`${path}: an existing test case may not go or change its name: ${item.name}`];
    const [now] = left.splice(at, 1);
    if (now!.checks < item.checks) return [`${path}: the test case ${item.name} has fewer assertions than before`];
    if (now!.branches > item.branches) return [`${path}: the test case ${item.name} may not get another condition or catch, behind which an assertion might not run`];
    return now!.returns > item.returns ? [`${path}: the test case ${item.name} may not get another way to return early`] : [];
  });
  if (changed.checks < old.checks) problems.push(`${path}: it has fewer assertions than before`);
  if (changed.rows < old.rows) problems.push(`${path}: its lists hold fewer rows of data than before`);
  if (changed.skips > old.skips) problems.push(`${path}: a test may not be skipped`);
  return problems;
}
