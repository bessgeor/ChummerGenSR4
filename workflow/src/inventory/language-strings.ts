import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SetupError } from "../host/setup-error.js";
import { adapter } from "../adapter.js";

/** The English language file of the app, relative to its source root. */
export const languageFile = join(...adapter.languageFile.split("/"));

export type LanguageString = { readonly key: string; readonly text: string };

function decode(text: string): string {
  return text.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (_, entity: string) => {
    switch (entity) {
      case "lt": return "<";
      case "gt": return ">";
      case "quot": return "\"";
      case "apos": return "'";
      case "amp": return "&";
      default: return String.fromCodePoint(entity.startsWith("#x") ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
    }
  });
}

/** Every `<string><key>…</key><text>…</text></string>` of a language file; a missing file or one without strings is a setup error. */
export function readLanguageStrings(root: string): LanguageString[] {
  const path = join(root, languageFile);
  if (!existsSync(path)) throw new SetupError(`The language file ${path} does not exist.`);
  const strings = [...readFileSync(path, "utf8").matchAll(/<string>\s*<key>([^<]*)<\/key>\s*<text>([^<]*)<\/text>\s*<\/string>/g)]
    .map((match) => ({ key: decode(match[1]!.trim()), text: decode(match[2]!) }));
  if (strings.length === 0) throw new SetupError(`The language file ${path} holds no string.`);
  return strings;
}
