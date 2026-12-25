import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";

/** What a character file says about the character a plan starts from. */
export const CharacterFactsSchema = z.strictObject({
  /** `career` when the file records the character as created, else `build`. */
  mode: z.enum(["build", "career"]),
  karma: z.number().int(),
  nuyen: z.number().int(),
  /** How the character was built: `BP` for build points, else the file's name of the method, such as `Karma`. */
  buildMethod: z.string().min(1),
  /** The build points the character was built with (`<bp>`): its allowance, not what is left of it. */
  buildPoints: z.number().int(),
  magicEnabled: z.boolean(),
  resonanceEnabled: z.boolean(),
  /** Absent from a file without the element, and from a context sealed before the facts held it, as are the two below. */
  metatype: z.string().optional(),
  /**
   * Whether its form shows the initiation or submersion page: always with magic or resonance in career mode or built with
   * Karma, and only when the file enables it for a character being built with build points.
   */
  initiationPageShown: z.boolean().optional(),
  /** The rules that are on in the settings file it names, as that file calls them; absent for `default.xml`. */
  rulesOn: z.array(z.string()).optional(),
});
export type CharacterFacts = z.infer<typeof CharacterFactsSchema>;

/** The text of a character file: UTF-16 with its byte order mark, as the app saves it, or UTF-8. */
function decode(bytes: Buffer, path: string): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    if (bytes.length % 2 !== 0) throw new SetupError(`The character file ${path} is UTF-16 with an odd number of bytes: it is cut short.`);
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString("utf16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  const text = bytes.toString("utf8");
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

/** The text content of each element directly under the root element, first occurrence by name; elements with children are left out. */
function rootFields(text: string): Map<string, string> {
  const fields = new Map<string, string>();
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z_][\w.:-]*)[^>]*?(\/?)>/g;
  let depth = 0;
  let open: { name: string; start: number; leaf: boolean } | null = null;
  for (let match = tag.exec(text); match !== null; match = tag.exec(text)) {
    const [whole, closing, name, selfClosing] = match;
    if (name === undefined) continue;
    if (closing === "/") {
      if (depth === 2 && open !== null && open.name === name && open.leaf && !fields.has(name)) fields.set(name, text.slice(open.start, match.index));
      if (depth === 2) open = null;
      depth--;
      continue;
    }
    if (selfClosing === "/") {
      if (depth === 1 && !fields.has(name)) fields.set(name, "");
      if (depth === 2 && open !== null) open.leaf = false;
      continue;
    }
    depth++;
    if (depth === 2) open = { name, start: match.index + whole.length, leaf: true };
    else if (depth > 2 && open !== null) open.leaf = false;
  }
  return fields;
}

function unescape(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
}

/** The rules a fixture settings file turns on. The app opens no character whose settings file is missing. */
function rulesOn(path: string, settings: string, settingsFolder: string): string[] {
  const file = join(settingsFolder, settings);
  if (!/^[\w -]+\.xml$/.test(settings) || !existsSync(file)) throw new SetupError(`The character file ${path} names the settings file ${settings}, which is not in ${settingsFolder}.`);
  return [...rootFields(decode(readFileSync(file), file))].filter(([, value]) => value.trim().toLowerCase() === "true").map(([name]) => name).sort();
}

/**
 * Reads the facts of a character file from the elements under its root: `created`, `karma`, `nuyen`, `buildmethod`, `bp`,
 * `magenabled` and `resenabled`. A file without one of them, or with a value that is not a whole number or `True`/`False`, is a setup error.
 * `metatype` and `initiationoverride` are read when the file has them, and the rules of a settings file other than `default.xml` from
 * `settingsFolder`, which is beside the folder of the character files.
 */
export function readCharacterFacts(path: string, settingsFolder = join(dirname(path), "..", "settings")): CharacterFacts {
  const fields = rootFields(decode(readFileSync(path), path));
  const field = (name: string): string => {
    const value = fields.get(name);
    if (value === undefined) throw new SetupError(`The character file ${path} has no <${name}> under its root element.`);
    return unescape(value);
  };
  const whole = (name: string): number => {
    const value = field(name);
    if (!/^-?\d+$/.test(value)) throw new SetupError(`The character file ${path} has <${name}>${value}</${name}>, which is not a whole number.`);
    return Number(value);
  };
  const flag = (name: string): boolean => {
    const value = field(name).toLowerCase();
    if (value !== "true" && value !== "false") throw new SetupError(`The character file ${path} has <${name}>${field(name)}</${name}>, which is neither True nor False.`);
    return value === "true";
  };
  const facts = {
    mode: flag("created") ? "career" as const : "build" as const, karma: whole("karma"), nuyen: whole("nuyen"), buildMethod: field("buildmethod"), buildPoints: whole("bp"),
    magicEnabled: flag("magenabled"), resonanceEnabled: flag("resenabled"),
  };
  const settings = fields.has("settings") ? field("settings") : "default.xml";
  const always = facts.mode === "career" || facts.buildMethod === "Karma";
  return {
    ...facts,
    ...(fields.has("metatype") ? { metatype: field("metatype") } : {}),
    ...(fields.has("initiationoverride") ? { initiationPageShown: always ? facts.magicEnabled || facts.resonanceEnabled : flag("initiationoverride") } : {}),
    ...(settings === "default.xml" ? {} : { rulesOn: rulesOn(path, settings, settingsFolder) }),
  };
}
