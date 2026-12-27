import { shown } from "../self/self-publication.js";
import { unpublishable } from "../publication/tuning-evidence.js";
import { withoutPaths } from "../publication/without-paths.js";
import { debtOf } from "./debt-history.js";
import type { Finding, RetroDocument } from "./retro-schemas.js";
import { isTaskKind } from "./task-kinds.js";

/** The branch of a retro's debt: not one of those whose pull requests the loop may merge. */
export const debtBranch = (retroId: string): string => `loop-debt/${retroId}`;

export const changesFolder = "openspec/changes";

/** One item of tooling debt, its texts free of the machine's paths. */
export type DebtItem = Finding & {
  /** The folder of its change in `openspec/changes/`. */
  readonly change: string;
};

const longestName = 48;

/** A folder name that says what the item is about and that no other item has. */
function changeName(title: string, retroId: string, number: number): string {
  const words = title.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let name = "debt";
  for (const word of words) {
    if (name.length + 1 + word.length > longestName) break;
    name += `-${word}`;
  }
  return `${name}-${retroId.split("-").at(-1)}-${number}`;
}

/** The debt a retro found that may be published, and the titles of what stays on the machine. */
export function debtItems(
  retro: RetroDocument,
  names: readonly string[],
): { readonly items: readonly DebtItem[]; readonly withheld: readonly string[] } {
  const items = debtOf(retro).map((finding, index): DebtItem => ({
    ...finding,
    title: withoutPaths(finding.title).replace(/\s+/g, " "),
    problem: withoutPaths(finding.problem),
    extent: withoutPaths(finding.extent),
    proposal: withoutPaths(finding.proposal),
    runs: finding.runs.map(({ run, why }) => ({ run, why: withoutPaths(why) })),
    change: changeName(finding.title, retro.retroId, index + 1),
  }));
  const mayShow = ({ title, problem, extent, proposal, runs }: DebtItem) =>
    [title, problem, extent, proposal, ...runs.map(({ why }) => why)].every(
      (text) => unpublishable(text, names) === null,
    );
  return {
    items: items.filter(mayShow),
    withheld: items.filter((item) => !mayShow(item)).map(({ title }) => title),
  };
}

const pieces = ({ topic }: RetroDocument) => (isTaskKind(topic) ? "tasks" : "runs");

function proposalText(item: DebtItem, retro: RetroDocument): string {
  return [
    `# ${item.title}`,
    "",
    "Origin: evolution",
    "",
    "Tooling debt that the harness found in a retro of its own work. It is approved once this file",
    "is on the default branch, and not built yet: whoever builds it adds the design, the specs and",
    "the tasks, and takes `skip_specs` out of `.openspec.yaml`.",
    "",
    "## Why",
    "",
    item.problem,
    "",
    `How far it holds: ${item.extent}`,
    "",
    "## What Changes",
    "",
    item.proposal,
    "",
    "## Evidence",
    "",
    `The retro \`${retro.retroId}\` of ${retro.topic} names these ${pieces(retro)}:`,
    "",
    ...item.runs.map(({ run, why }) => `- ${run} (\`${retro.runs[run]}\`): ${why}`),
    "",
  ].join("\n");
}

/** The files of the items' changes: open changes without specs, which come when one is built. */
export function debtFiles(
  retro: RetroDocument,
  items: readonly DebtItem[],
): (readonly [string, string])[] {
  const created = retro.endedUtc.slice(0, 10);
  const settings = `schema: spec-driven\ncreated: ${created}\nskip_specs: true\n`;
  return items.flatMap((item) => [
    [`${changesFolder}/${item.change}/.openspec.yaml`, settings] as const,
    [`${changesFolder}/${item.change}/proposal.md`, proposalText(item, retro)] as const,
  ]);
}

const counted = (count: number) => (count === 1 ? "1 item" : `${count} items`);

export const debtTitle = (retro: RetroDocument, items: readonly DebtItem[]): string =>
  `Tooling debt: ${counted(items.length)} from a retro of ${retro.topic}`;

export function describeDebt(
  retro: RetroDocument,
  items: readonly DebtItem[],
  withheld: number,
  names: readonly string[],
): string {
  const looked = `${Object.keys(retro.runs).length} ${pieces(retro)}`;
  return [
    `<!-- parity-loop-debt: ${retro.retroId} -->`,
    `**The harness looked back on ${looked} of ${retro.topic} and misses something it should ` +
      "have. A person decides: the loop never merges this pull request. Nothing is built by it.**",
    "",
    "- **Merge** it to approve the items. Each becomes an open change in `openspec/changes/`.",
    "- **Close** it to refuse them. A comment that says why is given to the next retro.",
    "- To approve only some, delete the folders of the others from the branch, then merge.",
    ...items.flatMap((item, index) => [
      "",
      `## Item ${index + 1}`,
      "",
      `\`${changesFolder}/${item.change}/\``,
      "",
      shown(item.title, names),
      "",
      "What goes wrong, and what it costs:",
      "",
      shown(`${item.problem}\n\n${item.extent}`, names),
      "",
      "What is missing:",
      "",
      shown(item.proposal, names),
    ]),
    ...(withheld === 0
      ? []
      : [
          "",
          `${counted(withheld)} more stay${withheld === 1 ? "s" : ""} on the machine, because ` +
            "the text holds something private. The dashboard shows it.",
        ]),
    "",
    "The findings are a model's. The program only checked that the evidence they name exists.",
    "",
  ].join("\n");
}
