import { join } from "node:path";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { ExecutionCoverageSchema, type CaseCoverage, type FailedAction, type FailureKind, type SideCoverage } from "../../../contracts/generated/typescript/parity-execution-coverage.js";
import { SetupError } from "../host/setup-error.js";
import { buildCoverageManifest, type PlannedCaptures } from "../inventory/coverage-manifest.js";
import type { CoverageManifest } from "../inventory/coverage-manifest-document.js";
import { readRunObservation } from "../inventory/run-observations.js";
import type { Scope } from "../inventory/scope.js";
import type { SourceInventory } from "../inventory/source-inventory-document.js";
import { readDocument } from "../steps/read-document.js";
import { countedPrompts, promptProofId } from "./targets.js";

/** The action both sides of a `failed-plan` scenario failed, with the kind both recorded. */
export type FailedPlanAction = { readonly index: number; readonly action: string; readonly kind: FailureKind };

/** What one scenario's run showed: whether every action ran, how it looked, and the coverage its trees proved. */
export type ScenarioProof = {
  readonly case: string;
  /**
   * `executed` when every action ran on both sides; `failed-plan` when both sides failed the same action with the same kind and
   * the run shows nothing else wrong with the case; `execution-failed` otherwise.
   */
  readonly execution: "executed" | "failed-plan" | "execution-failed";
  /** Each side's failures and actions not run, as `side: index action: reason`; empty when it executed. */
  readonly failures: readonly string[];
  /** The action both sides failed, for a `failed-plan`; null otherwise. */
  readonly failedAction: FailedPlanAction | null;
  /**
   * From the case's result rows, whether or not it executed; null for a plan that did not execute and has no row, as nothing of
   * it was compared.
   */
  readonly visual: { readonly outcome: "clear" | "finding"; readonly differing: readonly string[] } | null;
  /** The tooltips are counted apart from the controls, bindings and prompts, and are absent when the scenario showed none first. */
  readonly proofs: { readonly controls: readonly string[]; readonly interactions: readonly string[]; readonly tooltips?: readonly string[] };
};

export type ProofInput = {
  readonly runFolder: string;
  readonly inventory: SourceInventory;
  readonly scope: Scope;
  readonly baseline: CoverageManifest;
  /** Control IDs, and binding and prompt proof IDs, the registry proved for this source, which count as covered already. */
  readonly provedControls: ReadonlySet<string>;
  readonly provedInteractions: ReadonlySet<string>;
  /** Tooltip names the registry proved for this source. */
  readonly provedTooltips?: ReadonlySet<string>;
  /** The run's scenario cases with their planned captures. */
  readonly scenarios: readonly PlannedCaptures[];
};

/**
 * Reads a scenario run made with UI trees and decides each scenario's execution and visual outcomes and its proofs: the
 * controls the baseline left unobserved that the run's manifest observed in its case, the bindings the baseline left
 * unexercised that it exercised there, and the prompts that count for a binding (see `countedPrompts`) that the baseline left
 * unproved and it proved there, by their proof IDs (see `promptProofId`); and the tooltips the baseline left unshown that its
 * hovers showed. A scenario that did not execute proves nothing.
 */
export function proveScenarios(input: ProofInput): { manifest: CoverageManifest; proofs: ScenarioProof[] } {
  const coverage = readDocument(join(input.runFolder, "coverage.json"), ExecutionCoverageSchema);
  const results = readDocument(join(input.runFolder, "results.json"), CaptureResultsSchema);
  const manifest = buildCoverageManifest({ inventory: input.inventory, scope: input.scope, scopePath: input.scope.path, plan: input.scenarios, runs: [readRunObservation(input.runFolder)] });
  const before = {
    controls: new Map(input.baseline.controls.map((control) => [control.id, control.status])),
    interactions: new Map(input.baseline.interactions.map((interaction) => [interaction.id, interaction.status])),
    prompts: new Map(input.baseline.interactions.flatMap((interaction) => (interaction.status === "deferred" ? []
      : countedPrompts(interaction.prompts).map((prompt) => [promptProofId(interaction.id, prompt.id), prompt.status] as const)))),
    tooltips: new Map((input.baseline.tooltips ?? []).map((tooltip) => [tooltip.name, tooltip.status])),
  };
  const proofs = input.scenarios.map((scenario): ScenarioProof => {
    const covered = coverage.cases.find((item) => item.case === scenario.name);
    if (covered === undefined) throw new SetupError(`The scenario run ${input.runFolder} has no coverage of ${scenario.name}.`);
    const failures = covered.sides.flatMap(sideFailures);
    // The auditor also calls a run invalid for a capture without its file and a file without its capture, which no side field shows.
    const audited = coverage.invalidReasons.filter((reason) => reason.slice(0, reason.indexOf(":")) !== "failure" && reason.slice(reason.indexOf(":") + 1, reason.lastIndexOf("/")) === scenario.name);
    failures.push(...audited.map((reason) => `coverage: ${reason}`));
    // The runner compares the captures both sides performed, so a plan that failed later can still show a difference.
    const rows = results.results.filter((row) => row.case === scenario.name);
    const differing = rows.filter((row) => !row.passed).map((row) => row.capture);
    const visual: ScenarioProof["visual"] = { outcome: differing.length === 0 ? "clear" : "finding", differing };
    if (failures.length > 0) {
      const failedAction = audited.length === 0 ? sameFailure(covered) : null;
      return {
        case: scenario.name, execution: failedAction === null ? "execution-failed" : "failed-plan", failures, failedAction, visual: rows.length === 0 ? null : visual,
        proofs: { controls: [], interactions: [] },
      };
    }
    const controls = manifest.controls.filter((control) => control.status === "observed" && control.seenIn.some((seen) => seen.case === scenario.name)
      && before.controls.get(control.id) === "unobserved" && !input.provedControls.has(control.id)).map((control) => control.id);
    const bindings = manifest.interactions.filter((interaction) => interaction.status === "exercised" && interaction.proofs.some((proof) => proof.case === scenario.name)
      && before.interactions.get(interaction.id) === "unexercised" && !input.provedInteractions.has(interaction.id)).map((interaction) => interaction.id);
    const prompts = manifest.interactions.flatMap((interaction) => (interaction.status === "deferred" ? [] : countedPrompts(interaction.prompts).flatMap((prompt) => {
      const id = promptProofId(interaction.id, prompt.id);
      const proved = prompt.status === "proved" && prompt.proofs.some((proof) => proof.case === scenario.name);
      return proved && before.prompts.get(id) === "unproved" && !input.provedInteractions.has(id) ? [id] : [];
    })));
    const tooltips = (manifest.tooltips ?? []).filter((tooltip) => tooltip.status === "shown" && tooltip.proofs.some((proof) => proof.case === scenario.name)
      // A manifest written before tooltips were listed has no status for them: none of them was shown.
      && (before.tooltips.get(tooltip.name) ?? "unshown") === "unshown" && input.provedTooltips?.has(tooltip.name) !== true).map((tooltip) => tooltip.name);
    return {
      case: scenario.name, execution: "executed", failures: [], failedAction: null, visual,
      proofs: { controls, interactions: [...bindings, ...prompts], ...(tooltips.length > 0 ? { tooltips } : {}) },
    };
  });
  return { manifest, proofs };
}

/** What went wrong on one side of a case, as `side: index action (kind): reason`; also of a side a changed tool wrote, whose kinds may be new. */
export function sideFailures(side: Pick<SideCoverage, "contiguous" | "notRun"> & { readonly side: string; readonly startupFailure?: string | undefined; readonly failures: readonly (Omit<FailedAction, "kind"> & { readonly kind: string })[] }): string[] {
  return [
    // The runner's startup failure says that it is one.
    ...(side.startupFailure === undefined ? [] : [`${side.side}: ${side.startupFailure}`]),
    ...side.failures.map((failure) => `${side.side}: ${failure.index} ${failure.action} (${failure.kind}): ${failure.reason}`),
    ...(side.notRun > 0 ? [`${side.side}: ${side.notRun} actions not run`] : []),
    ...(side.contiguous ? [] : [`${side.side}: the recorded actions are not contiguous`]),
  ];
}

/**
 * The action both sides failed when the plan itself is at fault: each side ran from its first action in order, failed exactly one
 * action, with the same index and kind on both, and ran nothing after it. Any other failure, one side's alone above all, is no plan
 * failure: it may be a regression of the candidate.
 */
function sameFailure(covered: CaseCoverage): FailedPlanAction | null {
  const sides = ["canonical", "candidate"].map((name) => covered.sides.find((side) => side.side === name));
  if (sides.some((side) => side === undefined) || covered.sides.length !== 2) return null;
  const failed = sides.map((side) => {
    if (side!.startupFailure !== undefined || !side!.contiguous || side!.failures.length !== 1) return null;
    const failure = side!.failures[0]!;
    return side!.notRun === covered.plannedActions - failure.index - 1 ? failure : null;
  });
  const [canonical, candidate] = failed;
  if (canonical == null || candidate == null || canonical.index !== candidate.index || canonical.kind !== candidate.kind || canonical.action !== candidate.action) return null;
  return { index: candidate.index, action: candidate.action, kind: candidate.kind };
}

/** Whether a scenario proved coverage: it executed and its trees showed something the baseline and the registry did not. */
export function isProven(proof: ScenarioProof): boolean {
  return proof.execution === "executed" && newProofs(proof) > 0;
}

function newProofs(proof: ScenarioProof): number {
  return proof.proofs.controls.length + proof.proofs.interactions.length + (proof.proofs.tooltips?.length ?? 0);
}

/**
 * The controls, bindings, prompts and tooltips a scenario's captures newly proved. A scenario that was not captured, and one
 * whose plan both sides failed alike, yields 0; a capture that failed in any other way measured nothing, so it has no yield.
 */
export function scenarioYield(proof: ScenarioProof | undefined): number | null {
  if (proof === undefined) return 0;
  if (proof.execution === "execution-failed") return null;
  return newProofs(proof);
}
