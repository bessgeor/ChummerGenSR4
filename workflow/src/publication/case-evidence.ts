import type { RegistryEntry } from "../discovery/registry-document.js";
import type { NewCases } from "./case-files.js";

const markerPattern = /^<!-- parity-loop-cases: (\S+) -->/;

/** The discovery a pull request's first line names, or null. */
export function markedDiscovery(body: string): string | null {
  return markerPattern.exec(body)?.[1] ?? null;
}

const code = (text: string) => `\`${text.replaceAll("`", "'").replaceAll("|", "\\|")}\``;

function row(entry: RegistryEntry): string {
  const prompts = entry.proofs.interactions.filter((id) => id.includes("#")).length;
  return `| ${code(entry.case)} | ${code(entry.target)} | ${entry.actions.length} | ${entry.proofs.controls.length} | ${entry.proofs.interactions.length - prompts} | ${prompts} | ${entry.proofs.tooltips?.length ?? 0} | ${
    entry.visual.outcome === "clear" ? "alike" : "differ"} |`;
}

/** The models that made the plans: the records of a case are its discovery's rank job and its own scenario job. */
async function models(entries: readonly RegistryEntry[], modelOf: (recordId: string) => Promise<string | null>): Promise<string[]> {
  const steps = [["Chose what to test", /\/rank\/\d+$/], ["Wrote the test plans", /\/scenario\/\d+$/]] as const;
  const records = [...new Set(entries.flatMap((entry) => entry.provenance.records))];
  const rows: string[] = [];
  for (const [step, pattern] of steps) {
    const found = new Set<string>();
    for (const record of records.filter((item) => pattern.test(item))) found.add(await modelOf(record) ?? "not recorded");
    rows.push(`| ${step} | ${found.size === 0 ? "not recorded" : [...found].sort().join(", ")} |`);
  }
  return rows;
}

/** The description of a discovery's pull request; its first line names the discovery. */
export async function describeCases(found: NewCases, replaced: readonly string[], modelOf: (recordId: string) => Promise<string | null>): Promise<string> {
  return [
    `<!-- parity-loop-cases: ${found.discovery} -->`,
    "**The parity loop wrote these test cases, opened this pull request and merges it once CI passes. Nobody edited the cases by hand.**",
    "", "## Cases", "",
    "Each ran in the released app and in the current one before the loop kept it. The counts are what it reached that no case had reached before.", "",
    "| Case | Aimed at | Steps | Controls | Events | Messages | Tooltips | The two apps look |", "|---|---|---|---|---|---|---|---|", ...found.entries.map(row),
    ...(replaced.length === 0 ? [] : ["", `They replace cases that were proven on another version of the source: ${[...new Set(replaced)].map(code).join(", ")}.`]),
    ...(found.withheld.length === 0 ? [] : ["", `The loop keeps ${found.withheld.length} more to itself, because they may hold something private or need a character the repository lacks.`]),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...await models(found.entries, modelOf),
    "", "CI checks the case files. It cannot run the cases, which need a Windows desktop.", "",
    `Discovery \`${found.discovery}\`.`, "",
  ].join("\n");
}
