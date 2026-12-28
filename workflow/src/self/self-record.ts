import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { archiveStaged, OpenSpecRefusal, stageChange, type OpenSpecCli, type StagedChange } from "../fixes/fix-archiver.js";
import type { BranchGit } from "../git/branch-git.js";
import type { createScratchFolder } from "../host/scratch-folder.js";
import { treeWith } from "../publication/own-branch.js";
import type { AbilityEvidence } from "./ability-publication.js";
import type { ToolEvidence } from "./tool-publication.js";
import { reachOf } from "./self-prompts.js";
import { shown, type SelfChange } from "./self-publication.js";
import { recordFolder, type SpecsTask } from "./self-specs.js";

type Files = Readonly<Record<string, string>>;
type RecordDependencies = { readonly git: BranchGit; readonly openSpec: OpenSpecCli; readonly createScratchFolder: typeof createScratchFolder };

const code = (path: string) => `\`${path}\``;
const isSpec = (path: string) => /^specs\/[^/]+\/spec\.md$/.test(path);

/** What the program knows of a change once it is approved. */
type Facts = Pick<SelfChange, "summary" | "reviews" | "models" | "files" | "tests"> & {
  readonly title: string;
  /** What was wrong or missing, and the sentence before it. */
  readonly why: readonly [string, string];
  /** Of the plan. */
  readonly instructions: readonly string[];
  readonly reason: string;
  readonly test: string;
  /** Without text for the specs, why there is none. */
  readonly noSpecs: string;
  readonly checked: readonly string[];
  readonly unverified: readonly string[];
};

const lines = (...text: readonly string[]) => `${text.join("\n")}\n`;

/** The files of the change besides the text for the specs: no job writes them. */
function render(facts: Facts, specs: Files, names: readonly string[]): Record<string, string> {
  const { title, why, instructions, reason, test, files, tests, reviews, models } = facts;
  const capabilities = Object.keys(specs).map((path) => path.split("/")[1]!);
  const revised = reviews.length - 1;
  return {
    "proposal.md": lines(
      `# ${title.trim()}`, "", "Origin: evolution", "",
      "## Why", "", why[0], "", shown(why[1], names), "",
      "## What Changes", "", shown(facts.summary, names), "",
      "## Capabilities", "", ...(capabilities.length === 0 ? [facts.noSpecs] : capabilities.map((name) => `- ${code(name)}: see ${code(`specs/${name}/spec.md`)}.`)), "",
      "## Impact", "", ...files.filter((path) => !path.startsWith("openspec/")).map((path) => `- ${code(path)}`),
    ),
    "design.md": lines(
      "# Design", "", "The plan it was written from:", "", shown(instructions.join("\n"), names), "",
      "Its reason:", "", shown(reason, names), "", "What its tests show:", "", shown(test, names),
    ),
    "tasks.md": lines(
      "# Tasks", "", "- [x] 1.1 Find what is wrong or missing. Evidence: `proposal.md`.",
      `- [x] 1.2 Write the change and its tests. Evidence: ${tests.map(code).join(", ")}.`,
      "- [x] 1.3 Review it with another model. Evidence: `verification.md`.",
      "- [x] 1.4 Run the new tests with and without the change. Evidence: `verification.md`.",
    ),
    "verification.md": lines(
      "# Verification", "", "The loop checked the change before it committed this:", "",
      "- The program compiles with it.",
      ...facts.checked,
      `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
      ...models.map(({ step, model }) => `- ${step}: ${model ?? "the default model"}.`), "",
      "## Unverified", "", ...facts.unverified,
    ),
  };
}

const testsShow = (tests: readonly string[]) => `- The new tests (${tests.map(code).join(", ")}) fail on the source as it was and pass with the change.`;

/** The files of a repair's or a proposal's OpenSpec change. */
export function repairRecord(change: SelfChange, names: readonly string[], specs: Files = {}): Record<string, string> {
  const { plan } = change;
  const isProposal = reachOf(plan) === "proposal";
  return render({
    ...change, title: plan.title, instructions: plan.instructions, reason: plan.reason, test: plan.test,
    why: [`The loop stopped with a failure ${isProposal ? "whose cause lies in the code that judges its work" : "of its own code"}. The cause it found:`, plan.cause],
    noSpecs: isProposal ? "None: its developer wrote no text for the specs, and its reviewer agreed that no requirement changes." : "None is new or modified: a repair makes the code do what the specs already say.",
    checked: [testsShow(change.tests), ...(isProposal ? [`- By the loop's own word the check gets ${(plan.effect ?? "more_forgiving").replace("_", " ")}.`] : [])],
    unverified: [
      "- All other tests: CI runs them on the pull request.",
      isProposal ? "- Whether the effect on the check is as the loop says: whoever reviews the pull request decides." : "- The repair in use: the loop's next run is the first.",
    ],
  }, specs, names);
}

/** The files of an ability's OpenSpec change. */
export function abilityRecord(evidence: AbilityEvidence, names: readonly string[], specs: Files): Record<string, string> {
  const { plan, tests, differing, counted, failedWindowTests = [], ranWindowTests = false, revised = [] } = evidence;
  return render({
    ...evidence, title: plan.title, instructions: plan.instructions, reason: plan.reason, test: plan.test,
    why: ["The coverage goal counts things that no case of the loop could reach. What the program could not do:", plan.gap],
    noSpecs: "None.",
    checked: [
      `- The new tests (${tests.map(code).join(", ")}) pass with the change and not without it.`,
      "- The changed capture tool used the ability on both real apps: every action succeeded, the original app looked different after it, and the unchanged tool did not pass the same trial:",
      "", shown(evidence.trial, names), "",
      differing.length === 0 ? "- Both apps looked the same in that trial." : `- The apps differed in that trial in ${differing.map(code).join(", ")}.`,
      ...(counted === undefined ? [] : [`- The coverage counts ${counted.length} of its ${plan.items.length} planned items as reached by that trial.`]),
      ...(!ranWindowTests ? [] : [failedWindowTests.length === 0 ? "- Its window tests passed on the loop's machine." : `- FAILED on the loop's machine: ${failedWindowTests.length} of its window tests. The pull request names them, and CI has to settle why.`]),
      ...revised.map((what) => `- Revised for ${what}.`),
    ],
    unverified: ["- All other tests: CI runs them on the pull request.", "- The ability in the loop's own cases: its next runs are the first."],
  }, specs, names);
}

/** The files of the OpenSpec change of a tool. */
export function toolRecord(evidence: ToolEvidence, names: readonly string[], specs: Files): Record<string, string> {
  const { plan, finding, goal } = evidence;
  const effect = (plan.effect ?? "more_forgiving").replace("_", " ");
  return render({
    ...evidence, title: plan.title, instructions: plan.instructions, reason: plan.reason, test: plan.test,
    why: [`A retro of the loop's work for the goal ${goal} found something missing:`, [finding.problem, "", `Cause: ${plan.cause}`, "", `Solved when: ${finding.success}`, ...(finding.also ?? []).flatMap((other) => ["", `It answers a finding of the same cause, too: ${other.title}`, "", `Solved when: ${other.success}`])].join("\n")],
    noSpecs: "None: its developer wrote no text for the specs, and its reviewer agreed that no requirement changes.",
    checked: [testsShow(evidence.tests), `- By the loop's own word the code that judges its work gets ${effect}.`],
    unverified: ["- All other tests: CI runs them on the pull request.", "- Whether it solves the finding: the loop's later work is held against the target."],
  }, specs, names);
}

/** Works on a change in a staging root of its own that holds `given`, by path below `openspec/`. */
function inStaging<T>({ createScratchFolder }: RecordDependencies, given: Files, use: (staging: string) => T): T {
  const scratch = createScratchFolder("workflow-self-record-");
  try {
    for (const [path, text] of Object.entries({ "config.yaml": "schema: spec-driven\n", ...given })) {
      mkdirSync(dirname(join(scratch.path, "openspec", path)), { recursive: true });
      writeFileSync(join(scratch.path, "openspec", path), text);
    }
    return use(scratch.path);
  } finally {
    scratch.remove();
  }
}

/** `commit` with the files of a staged change in `folder`. */
function treeWithFolder(git: BranchGit, commit: string, staged: string, folder: string): string {
  const files = readdirSync(staged, { recursive: true, encoding: "utf8" }).filter((name) => statSync(join(staged, name)).isFile());
  return treeWith(git, commit, files.map((name) => [`${folder}/${name.replaceAll("\\", "/")}`, readFileSync(join(staged, name), "utf8").replaceAll("\r\n", "\n")] as const));
}

/** The text for the specs that a commit holds in the change `name`, by path below its folder. */
export function specsIn(git: BranchGit, commit: string, name: string): Record<string, string> {
  const folder = `${recordFolder(name)}/`;
  const paths = git(["ls-tree", "-r", "--name-only", "-z", commit, "--", folder]).split("\0").map((path) => path.slice(folder.length)).filter(isSpec);
  return Object.fromEntries(paths.map((path) => [path, git(["show", `${commit}:${folder}${path}`])]));
}

const staged = (staging: string, name: string, files: Files, hasSpecs: boolean): StagedChange => ({ staging, name, schema: "spec-driven", files, skipsSpecs: !hasSpecs });

/** The tree of `tip` with the change of a repair in the archive, made and validated by the OpenSpec CLI. */
export function treeWithArchived(dependencies: RecordDependencies, name: string, files: Files, tip: string): string {
  return inStaging(dependencies, {}, (staging) => {
    const archived = archiveStaged(dependencies.openSpec, staged(staging, name, files, false));
    return treeWithFolder(dependencies.git, tip, archived, `openspec/changes/archive/${basename(archived)}`);
  });
}

/** The tree of `tip` with the open change of a proposal or an ability, made and validated by the OpenSpec CLI; whoever merges it archives it. */
export function treeWithOpen(dependencies: RecordDependencies, name: string, files: Files, specs: Files, tip: string): string {
  return inStaging(dependencies, {}, (staging) => {
    const folder = stageChange(dependencies.openSpec, staged(staging, name, { ...files, ...specs }, Object.keys(specs).length > 0));
    return treeWithFolder(dependencies.git, tip, folder, recordFolder(name));
  });
}

/** What is wrong with the text for the specs that `tip` holds, or null: it is archived on a copy of the specs of `base`, as it will be once merged. */
export function specsProblem(dependencies: RecordDependencies, { name, isRequired }: SpecsTask, base: string, tip: string): string | null {
  const { git, openSpec } = dependencies;
  const specs = specsIn(git, tip, name);
  const paths = Object.keys(specs);
  if (paths.length === 0) return isRequired ? `The change has no text for the specs in ${recordFolder(name)}/specs/<capability>/spec.md.` : null;
  const known = paths.filter((path) => git(["ls-tree", "--name-only", base, "--", `openspec/${path}`]).trim() !== "");
  return inStaging(dependencies, Object.fromEntries(known.map((path) => [path, git(["show", `${base}:openspec/${path}`])])), (staging) => {
    try {
      stageChange(openSpec, staged(staging, name, { "proposal.md": "# Try\n\n## Why\n\nIt tries the text for the specs before the review.\n\n## What Changes\n\n- The specs.\n", "tasks.md": "- [x] 1.1 Try it.\n", ...specs }, true));
      openSpec(["archive", name, "-y"], staging);
      return null;
    } catch (error) {
      if (!(error instanceof OpenSpecRefusal)) throw error;
      return `OpenSpec refuses the text for the specs:\n${error.message.replaceAll(staging, "")}`;
    }
  });
}
