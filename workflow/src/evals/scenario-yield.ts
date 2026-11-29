import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { planCases, readCaseFile } from "../cases/case-plan.js";
import type { ScenarioContext } from "../discovery/discovery-context.js";
import type { Plan } from "../discovery/job-schemas.js";
import { scenarioActions } from "../discovery/plan-validator.js";
import { proveScenarios, scenarioYield, type ScenarioProof } from "../discovery/proof.js";
import { actionsSha256, scenarioName, writeScenarioCaseFile } from "../discovery/scenario-cases.js";
import { SetupError } from "../host/setup-error.js";
import { CoverageManifestSchema } from "../inventory/coverage-manifest-document.js";
import { readRunObservation } from "../inventory/run-observations.js";
import { readScope } from "../inventory/scope.js";
import { SourceInventorySchema } from "../inventory/source-inventory-document.js";
import { requireCoveredCases } from "../steps/capture-step.js";
import { readDocument } from "../steps/read-document.js";
import { datasetFolders } from "./dataset.js";
import { frozenBaselineFiles, type DiscoveryDatasetItem } from "./discovery-dataset.js";
import type { CaptureSettings, ScenarioCaptureHost } from "./eval-sample.js";

/** The yield a recorded plan was labelled with when a sample's plan has the same fixture case and actions, else null. */
export function recordedYield(plan: Plan, item: Pick<DiscoveryDatasetItem, "recorded">): number | null {
  const sha256 = actionsSha256(plan.case, scenarioActions(plan));
  return item.recorded?.find((entry) => entry.actionsSha256 === sha256)?.yield ?? null;
}

/** Fails unless every item can be captured: a capture is measured against the coverage baseline frozen with the item. */
export function requireCaptureBaselines(items: readonly Pick<DiscoveryDatasetItem, "itemId" | "baseline" | "proved">[], dataset: string): void {
  const missing = items.filter((item) => item.baseline === undefined || item.proved === undefined).map((item) => item.itemId);
  if (missing.length > 0) {
    throw new SetupError(`--capture needs the coverage baseline frozen with each item, and ${missing.length} items of ${dataset} have none (${missing.join(", ")}); `
      + "freeze a new version of the dataset while their baseline thread's inventory exists.");
  }
}

/**
 * Fails unless the built candidate is the one every item's context was sealed for: a capture of another app would measure other
 * coverage than the baseline holds.
 */
export function requireSealedCandidate(items: readonly { readonly itemId: string; readonly context: Pick<ScenarioContext, "source"> }[], built: string | undefined): void {
  if (built === undefined) throw new SetupError("--capture needs the built candidate, and no build recorded its SHA-256; run npm start, which builds it.");
  const other = items.filter((item) => item.context.source.candidate !== built);
  if (other.length > 0) {
    throw new SetupError(`The built candidate ${built.slice(0, 12)} is not the one ${other.length} dataset items were sealed for (`
      + `${other.map((item) => `${item.itemId}: ${item.context.source.candidate.slice(0, 12)} of commit ${item.context.source.commit}`).join("; ")}); `
      + "a capture would measure another app. Build that source with npm start, or run the items of the built one.");
  }
}

export type CapturedYield = {
  readonly runFolder: string;
  readonly execution: ScenarioProof["execution"];
  /** Null when the capture failed for another reason than the plan (`execution-failed`): the sample has no yield. */
  readonly yield: number | null;
};

export type YieldCapture = {
  readonly host: ScenarioCaptureHost;
  readonly settings: CaptureSettings;
  /** The dataset folder, which holds the item's context copy and its frozen baseline. */
  readonly datasetFolder: string;
  readonly item: DiscoveryDatasetItem;
  readonly context: ScenarioContext;
  readonly plan: Plan;
  /** The folder for the generated case file. */
  readonly folder: string;
  readonly signal?: AbortSignal;
};

/**
 * Captures a valid plan as discovery captures its plans: one scenario case of the context's fixture copy, run with UI trees on the
 * built candidate, which must be the candidate the context was sealed for. Its yield is what its trees proved that the frozen
 * baseline left unobserved or unexercised and the registry had not proved before the item's records: 0 for a plan both sides
 * failed the same way, none for any other failure.
 */
export async function captureYield(input: YieldCapture): Promise<CapturedYield> {
  const { context, plan, item } = input;
  // The run checked this before its jobs started; a build since then would capture another app.
  requireSealedCandidate([{ itemId: item.itemId, context }], input.host.candidateSha256());
  if (item.baseline === undefined || item.proved === undefined) throw new SetupError(`Dataset item ${item.itemId} has no frozen coverage baseline to capture against.`);
  const fixture = context.fixtures.find((entry) => entry.case === plan.case);
  if (fixture === undefined) throw new Error(`The valid plan of item ${item.itemId} names the case ${plan.case}, which its context does not have.`);
  const actions = scenarioActions(plan);
  const caseFile = join(input.folder, "cases.json");
  mkdirSync(input.folder, { recursive: true });
  writeScenarioCaseFile(caseFile, readCaseFile(input.settings.caseFile), [{
    fixturePath: join(datasetFolders(input.datasetFolder).context(item.contextHash), fixture.copy.path), mode: fixture.mode,
    scenario: scenarioName(context.target.id, plan.case, actions), actions,
  }]);
  const [planned] = planCases(caseFile, [], []).cases;
  const { runFolder } = await input.host.capture(input.settings, caseFile, [planned!.name], input.signal);
  requireCoveredCases(`the capture of item ${item.itemId}`, runFolder, [planned!.name]);
  const captured = readRunObservation(runFolder).candidateSha256;
  if (captured !== context.source.candidate) {
    throw new SetupError(`The capture run ${runFolder} captured the candidate ${captured.slice(0, 12)}, not ${context.source.candidate.slice(0, 12)}.`);
  }
  const files = frozenBaselineFiles(datasetFolders(input.datasetFolder).baseline(item.baseline));
  const { proofs } = proveScenarios({
    runFolder, inventory: readDocument(files.inventory, SourceInventorySchema), scope: readScope(files.scope), baseline: readDocument(files.manifest, CoverageManifestSchema),
    provedControls: new Set(item.proved.controls), provedInteractions: new Set(item.proved.interactions),
    scenarios: [{ name: planned!.name, mode: fixture.mode, captures: plan.actions.filter((action) => action.type === "capture").map((action) => action.name!) }],
  });
  const proof = proofs[0]!;
  return { runFolder, execution: proof.execution, yield: proof.execution === "execution-failed" ? null : scenarioYield(proof) };
}
