import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { archiveStaged, type OpenSpecCli } from "../fixes/fix-archiver.js";
import type { BranchGit } from "../git/branch-git.js";
import type { createScratchFolder } from "../host/scratch-folder.js";
import { treeWith } from "../publication/own-branch.js";
import { shown, type SelfChange } from "./self-publication.js";

/** The name of a repair's OpenSpec change: what it does, and the end of its ID, which no other repair has. */
export function recordName({ repairId, plan }: Pick<SelfChange, "repairId" | "plan">): string {
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return ["repair", slug(slug(plan.title).slice(0, 40)), slug(repairId.slice(-8))].filter((part) => part !== "").join("-");
}

const code = (path: string) => `\`${path}\``;

/** The files of a repair's OpenSpec change, from what the program knows of it: no job writes them. */
export function repairRecord(change: SelfChange, names: readonly string[]): Record<string, string> {
  const { plan, files, tests, reviews } = change;
  const revised = reviews.length - 1;
  const lines = (...text: readonly string[]) => `${text.join("\n")}\n`;
  return {
    "proposal.md": lines(
      `# ${plan.title.trim()}`, "", "Origin: evolution", "",
      "## Why", "", "The loop stopped with a failure of its own code. The cause it found:", "", shown(plan.cause, names), "",
      "## What Changes", "", shown(change.summary, names), "",
      "## Capabilities", "", "None is new or modified: a repair makes the code do what the specs already say.", "",
      "## Impact", "", ...files.map((path) => `- ${code(path)}`),
    ),
    "design.md": lines(
      "# Design", "", "The plan the repair was written from:", "", shown(plan.instructions.join("\n"), names), "",
      "Its reason:", "", shown(plan.reason, names), "", "What its test shows:", "", shown(plan.test, names),
    ),
    "tasks.md": lines(
      "# Tasks", "", "- [x] 1.1 Find the cause of the failure. Evidence: `proposal.md`.",
      `- [x] 1.2 Repair it and add a test. Evidence: ${tests.map(code).join(", ")}.`,
      "- [x] 1.3 Review it with another model. Evidence: `verification.md`.",
      "- [x] 1.4 Run the new tests with and without the repair. Evidence: `verification.md`.",
    ),
    "verification.md": lines(
      "# Verification", "", "The loop checked the repair before it committed this:", "",
      "- The program compiles with it.",
      `- The new tests (${tests.map(code).join(", ")}) fail on the source as it was and pass with the repair.`,
      `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
      ...change.models.map(({ step, model }) => `- ${step}: ${model ?? "the default model"}.`), "",
      "## Unverified", "",
      "- All other tests: CI runs them on the pull request, which is merged only when they pass.",
      "- The repair in use: the loop's next run is the first.",
    ),
  };
}

type RecordDependencies = { readonly git: BranchGit; readonly openSpec: OpenSpecCli; readonly createScratchFolder: typeof createScratchFolder };

/** The tree of `tip` with the repair's change in the archive, made and validated by the OpenSpec CLI. */
export function treeWithRecord({ git, openSpec, createScratchFolder }: RecordDependencies, change: SelfChange, tip: string, names: readonly string[]): string {
  const scratch = createScratchFolder("workflow-self-record-");
  try {
    mkdirSync(join(scratch.path, "openspec"));
    writeFileSync(join(scratch.path, "openspec", "config.yaml"), "schema: spec-driven\n");
    const archived = archiveStaged(openSpec, { staging: scratch.path, name: recordName(change), schema: "spec-driven", files: repairRecord(change, names), skipsSpecs: true });
    const folder = `openspec/changes/archive/${basename(archived)}`;
    return treeWith(git, tip, readdirSync(archived).map((file) => [`${folder}/${file}`, readFileSync(join(archived, file), "utf8").replaceAll("\r\n", "\n")] as const));
  } finally {
    scratch.remove();
  }
}
