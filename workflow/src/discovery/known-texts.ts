import { SetupError } from "../host/setup-error.js";
import type { CoverageManifest } from "../inventory/coverage-manifest-document.js";
import type { LanguageString } from "../inventory/language-strings.js";
import type { SourceInventory } from "../inventory/source-inventory-document.js";

export { languageFile, readLanguageStrings, type LanguageString } from "../inventory/language-strings.js";

function sorted(values: Iterable<string>): string[] {
  return [...new Set(values)].filter((value) => value.length > 0).sort();
}

/**
 * The tab texts a `selectTab` may name in a form class: the designer texts of its tab pages, the language file's `Tab_`
 * strings, and the pages the baseline's exercise proofs name for the class.
 */
export function knownTabTexts(className: string, inventory: SourceInventory, manifest: CoverageManifest, strings: readonly LanguageString[]): string[] {
  const item = inventory.classes.find((entry) => entry.name === className);
  if (item === undefined) throw new SetupError(`The source inventory has no class ${className}.`);
  const designer = item.controls.filter((control) => control.type.endsWith("TabPage")).map((control) => control.text ?? "");
  const language = strings.filter((entry) => entry.key.startsWith("Tab_")).map((entry) => entry.text);
  const proofs = manifest.interactions.flatMap((interaction) => (interaction.class === className && interaction.status === "exercised"
    ? interaction.proofs.flatMap((proof) => ("fromPage" in proof ? [proof.fromPage, proof.toPage] : [])) : []));
  return sorted([...designer, ...language, ...proofs]);
}

/** The labels a `waitFor` may name: the designer texts of the active and reachable classes' controls and every string of the language file. */
export function knownLabels(inventory: SourceInventory, manifest: CoverageManifest, strings: readonly LanguageString[]): string[] {
  const active = new Set(manifest.classes.filter((item) => item.scope !== "deferred").map((item) => item.name));
  const designer = inventory.classes.filter((item) => active.has(item.name)).flatMap((item) => item.controls.map((control) => control.text ?? ""));
  return sorted([...designer, ...strings.map((entry) => entry.text)]);
}
