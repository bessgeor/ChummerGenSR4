// What each character file says about its character. The harness starts this as a block of its own:
//   node character-facts.mjs <request.json> <answer.json>
// The request's `input.files` names the files, each with the place its copy was made from. The
// answer's `output.facts` holds an object for each, in the same order. A file that cannot be read
// so is a finding, and the answer is then `failed`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** A file that does not say what every character file says. */
class Unreadable extends Error {}

/** The text of a character file: UTF-16 with its byte order mark, as the app saves it, or UTF-8. */
function decode(bytes, path) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    if (bytes.length % 2 !== 0) throw new Unreadable(`The character file ${path} is UTF-16 with an odd number of bytes: it is cut short.`);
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
function rootFields(text) {
  const fields = new Map();
  const tag = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z_][\w.:-]*)[^>]*?(\/?)>/g;
  let depth = 0;
  let open = null;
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

function unescape(value) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
}

/** The rules a fixture settings file turns on. The app opens no character whose settings file is missing. */
function rulesOn(path, settings, settingsFolder) {
  const file = join(settingsFolder, settings);
  if (!/^[\w -]+\.xml$/.test(settings) || !existsSync(file)) throw new Unreadable(`The character file ${path} names the settings file ${settings}, which is not in ${settingsFolder}.`);
  return [...rootFields(decode(readFileSync(file), file))].filter(([, value]) => value.trim().toLowerCase() === "true").map(([name]) => name).sort();
}

/**
 * Reads the facts of a character file from the elements under its root: `created`, `karma`, `nuyen`, `buildmethod`, `bp`,
 * `magenabled` and `resenabled`. A file without one of them, or with a value that is not a whole number or `True`/`False`, is unreadable.
 * `metatype` and `initiationoverride` are read when the file has them, and the rules of a settings file other than `default.xml` from
 * `settingsFolder`, which is beside the folder of the character files.
 */
function readCharacterFacts(path, settingsFolder) {
  const fields = rootFields(decode(readFileSync(path), path));
  const field = (name) => {
    const value = fields.get(name);
    if (value === undefined) throw new Unreadable(`The character file ${path} has no <${name}> under its root element.`);
    return unescape(value);
  };
  const whole = (name) => {
    const value = field(name);
    if (!/^-?\d+$/.test(value)) throw new Unreadable(`The character file ${path} has <${name}>${value}</${name}>, which is not a whole number.`);
    return Number(value);
  };
  const flag = (name) => {
    const value = field(name).toLowerCase();
    if (value !== "true" && value !== "false") throw new Unreadable(`The character file ${path} has <${name}>${field(name)}</${name}>, which is neither True nor False.`);
    return value === "true";
  };
  const facts = {
    mode: flag("created") ? "career" : "build", karma: whole("karma"), nuyen: whole("nuyen"), buildMethod: field("buildmethod"), buildPoints: whole("bp"),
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

const [requestFile, answerFile] = process.argv.slice(-2);
const { input } = JSON.parse(readFileSync(requestFile, "utf8"));
const facts = [];
const findings = [];
for (const { path, original } of input.files) {
  try {
    facts.push(readCharacterFacts(path, join(dirname(original), "..", "settings")));
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    findings.push({ says: error.message });
  }
}
const answer = findings.length === 0
  ? { outcome: "passed", findings, proof: [], output: { facts } }
  : { outcome: "failed", findings, proof: [] };
writeFileSync(answerFile, JSON.stringify({ schemaVersion: 1, ...answer }));
