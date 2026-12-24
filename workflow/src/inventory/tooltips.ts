import { tokenize, type Token } from "./code-parser.js";

/** `name` or `this.name` at a token: the name, or null when something else stands there. */
function ownName(tokens: readonly Token[], at: number): string | null {
  const own = tokens[at]?.text === "this" && tokens[at + 1]?.text === "." ? at + 2 : at;
  const name = tokens[own];
  if (name?.kind !== "ident" || !/^[,)]$/.test(tokens[own + 1]?.text ?? "")) return null;
  return name.text;
}

/**
 * The tooltips a class's code gives its controls: a control's name for `<tip>.SetToolTip(<control>, …)`, and
 * `<tree>.nodes` for a tree whose selected node takes a text with `<tree>.SelectedNode.ToolTipText = …`. Each stands once,
 * however many texts the code can give it.
 */
export function tooltipsIn(path: string, text: string, declared: ReadonlySet<string>): string[] {
  if (!text.includes("ToolTip")) return [];
  const tokens = tokenize(path, text);
  const found = new Set<string>();
  tokens.forEach((token, index) => {
    if (token.text === "SetToolTip" && tokens[index + 1]?.text === "(") {
      const name = ownName(tokens, index + 2);
      if (name !== null && declared.has(name)) found.add(name);
    }
    if (token.text !== "ToolTipText" || tokens[index + 1]?.text !== "=") return;
    const [tree, , member] = tokens.slice(Math.max(index - 4, 0), index);
    if (tree !== undefined && member?.text === "SelectedNode" && declared.has(tree.text)) {
      found.add(`${tree.text}.nodes`);
    }
  });
  return [...found].sort();
}
