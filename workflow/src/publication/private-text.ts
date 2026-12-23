import { withoutPaths } from "./without-paths.js";

const kinds: readonly (readonly [string, RegExp])[] = [
  ["an e-mail address", /[\w.+-]+@[\w-]+\.[\w-]+/],
  ["a path of a machine", /(?<![\w.:/-])(?:\/(?:etc|opt|srv|data|mnt|media|usr|private|proc|run|Volumes)\/|\/\/(?=\w))|%\w+%[\\/]|\bfile:|\\Users\\/i],
  ["a link", /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.\w/i],
  ["a key", /\b(?:sk-[\w-]{16,}|gh[a-z]_\w{16,}|github_pat_\w{16,}|xox[a-z]-[\w-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{30,}|glpat-[\w-]{16,}|eyJ[\w-]{10,}\.[\w-]{10,})|-----BEGIN /],
];

/** What a text holds that no public repository should get, or null. It knows shapes, not meaning: a private name in plain words passes. */
export function privateText(text: string): string | null {
  if (withoutPaths(text) !== text) return "a path of a machine";
  return kinds.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** Whether a text names one of `names` as a word of its own, whatever the letter case. */
export function namesOne(text: string, names: readonly string[]): boolean {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}_-]+/u);
  return names.some((name) => name.length > 2 && words.includes(name.toLowerCase()));
}

/** Every text in a JSON value, the names of its fields included. */
export function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, item]) => [name, ...textsOf(item)]);
}
