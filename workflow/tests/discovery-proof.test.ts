import { deepStrictEqual, strictEqual, throws } from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { CaptureResults } from "../../contracts/generated/typescript/parity-capture-results.js";
import type { ExecutionCoverage, FailureKind } from "../../contracts/generated/typescript/parity-execution-coverage.js";
import { isProven, proveScenarios } from "../src/discovery/proof.js";
import type { RegistryEntry } from "../src/discovery/registry-document.js";
import { admit, emptyRegistry, provedFor, readRegistry, registryPaths, renderCaseFile, writeRegistry } from "../src/discovery/registry.js";
import { actionsSha256, scenarioName, writeScenarioCaseFile } from "../src/discovery/scenario-cases.js";
import { planCases } from "../src/cases/case-plan.js";
import { canonicalJson } from "../src/diagnosis/context.js";
import { sha256Text } from "../src/steps/fingerprint.js";
import { SetupError } from "../src/host/setup-error.js";
import { formTree, scratch, writeRun, type CaseSpec } from "./inventory-fixtures.js";
import { inventory, manifestWith, scope } from "./discovery-fixtures.js";

const armorCase = "build-Alpha@armor";
const tabsCase = "build-Alpha@tabs";

/** A scenario run: the trees and coverage of `writeRun`, every side clean unless `failed` names the case, and result rows. */
type SideFailure = { readonly index: number; readonly kind: FailureKind; /** Actions not run after it; by default every action after it. */ readonly notRun?: number };

function scenarioRun(cases: readonly CaseSpec[], options: {
  failed?: string; differing?: readonly string[]; invalidReasons?: readonly string[];
  /** By case, each side's one failure. */
  sides?: Readonly<Record<string, Partial<Record<"canonical" | "candidate", SideFailure>>>>;
  /** By case, the candidate's startup failure as the runner words it: that side performed nothing. */
  startup?: Readonly<Record<string, string>>;
} = {}): string {
  const folder = writeRun(scratch(), "20261003T120000Z-0000aaaa", cases);
  const coverage = JSON.parse(readFileSync(join(folder, "coverage.json"), "utf8")) as ExecutionCoverage;
  for (const item of coverage.cases) {
    item.plannedActions = cases.find((spec) => spec.case === item.case)!.actions.length;
    item.sides = item.sides.map((side) => {
      const failed = options.sides?.[item.case]?.[side.side];
      if (failed !== undefined) {
        const action = cases.find((spec) => spec.case === item.case)!.actions[failed.index]!.action;
        return { ...side, contiguous: true, notRun: failed.notRun ?? item.plannedActions - failed.index - 1, failures: [{ index: failed.index, action, reason: failed.kind, kind: failed.kind }] };
      }
      const startup = side.side === "candidate" ? options.startup?.[item.case] : undefined;
      if (startup !== undefined) return { ...side, contiguous: true, notRun: item.plannedActions, startupFailure: startup, failures: [] };
      return {
        ...side, contiguous: true, notRun: 0,
        failures: item.case === options.failed && side.side === "candidate" ? [{ index: 1, action: "waitFor:Selected Armor", reason: "TimeoutException: timed out", kind: "timeout" as const }] : [],
      };
    });
  }
  coverage.invalidReasons = [...(options.invalidReasons ?? [])];
  coverage.valid = coverage.invalidReasons.length === 0;
  writeFileSync(join(folder, "coverage.json"), JSON.stringify(coverage));
  const results: CaptureResults = {
    runId: "20261003T120000Z-0000aaaa", threshold: 0.00004,
    // The runner has a row for a capture both sides performed: none after a side's failure.
    results: cases.flatMap((item) => item.captures.filter((capture) => {
      const failures = [...Object.values(options.sides?.[item.case] ?? {}).map((failure) => failure.index), ...(item.case === options.failed ? [1] : []), ...(options.startup?.[item.case] === undefined ? [] : [0])];
      return item.actions.findIndex((action) => action.action === `capture:${capture.capture}`) < Math.min(item.actions.length, ...failures);
    }).map((capture) => {
      const differs = options.differing?.includes(`${item.case}/${capture.capture}`) ?? false;
      return {
        case: item.case, characterFile: "Alpha.chum", mode: "build" as const, capture: capture.capture, passed: !differs,
        reason: differs ? "visual-difference" as const : "within-threshold" as const, difference: differs ? 0.01 : 0,
      };
    })),
  };
  writeFileSync(join(folder, "results.json"), JSON.stringify(results));
  return folder;
}

const armorSpec: CaseSpec = {
  case: armorCase, actions: [{ action: "selectTab:Street Gear", outcome: "performed" }, { action: "selectTab:Armor", outcome: "performed" }, { action: "capture:armor", outcome: "performed" }],
  captures: [{ capture: "armor", outcome: "performed", tree: formTree("Street Gear", "Armor", [["lblArmorCost", 7], ["lblKarma", 2]]) }],
};
const tabsSpec: CaseSpec = {
  case: tabsCase,
  actions: [{ action: "capture:lifestyle", outcome: "performed" }, { action: "selectTab:Armor", outcome: "performed" }, { action: "capture:armor", outcome: "performed" }],
  captures: [
    { capture: "lifestyle", outcome: "performed", tree: formTree("Street Gear", "Lifestyle") },
    { capture: "armor", outcome: "performed", tree: formTree("Street Gear", "Armor") },
  ],
};
const plan = [{ name: armorCase, mode: "build" as const, captures: ["armor"] }, { name: tabsCase, mode: "build" as const, captures: ["lifestyle", "armor"] }];
const observedBefore = ["frmMain.menuStrip", "frmCreate.tabCharacterTabs", "frmCreate.tabStreetGear", "frmCreate.tabStreetGearTabs", "frmCreate.lblKarma"];

function prove(runFolder: string, proved: { controls?: string[]; interactions?: string[] } = {}) {
  return proveScenarios({
    runFolder, inventory, scope, baseline: manifestWith(observedBefore), scenarios: plan,
    provedControls: new Set(proved.controls ?? []), provedInteractions: new Set(proved.interactions ?? []),
  }).proofs;
}

test("a scenario proves the controls its trees show that the baseline left unobserved, and a selection by the exercise rule", () => {
  const [armor, tabs] = prove(scenarioRun([armorSpec, tabsSpec]));
  deepStrictEqual(armor, {
    case: armorCase, execution: "executed", failures: [], failedAction: null, visual: { outcome: "clear", differing: [] },
    proofs: { controls: ["frmCreate.tabArmor", "frmCreate.lblArmorCost"], interactions: [] },
  });
  deepStrictEqual(tabs!.proofs, { controls: ["frmCreate.tabLifestyle", "frmCreate.tabArmor"], interactions: ["frmCreate.tabStreetGearTabs.SelectedIndexChanged"] });
  strictEqual(isProven(armor!), true);
});

test("what the registry proved is no proof again, and a clean scenario without proof is not proven", () => {
  const [armor] = prove(scenarioRun([armorSpec, tabsSpec]), { controls: ["frmCreate.tabArmor", "frmCreate.lblArmorCost"] });
  deepStrictEqual(armor!.proofs, { controls: [], interactions: [] });
  strictEqual(isProven(armor!), false);
});

test("a failed action makes the scenario execution-failed without proof; a differing row is a finding", () => {
  const [armor, tabs] = prove(scenarioRun([armorSpec, tabsSpec], { failed: armorCase, differing: [`${tabsCase}/armor`] }));
  deepStrictEqual(armor, {
    case: armorCase, execution: "execution-failed", failures: ["candidate: 1 waitFor:Selected Armor (timeout): TimeoutException: timed out"], failedAction: null, visual: null,
    proofs: { controls: [], interactions: [] },
  });
  strictEqual(isProven(armor!), false);
  deepStrictEqual(tabs!.visual, { outcome: "finding", differing: ["armor"] });
});

test("both sides failing the same action with the same kind is a failed plan; any other pair of failures is an execution failure", () => {
  const both = { canonical: { index: 1, kind: "no-change" as const }, candidate: { index: 1, kind: "no-change" as const } };
  const [armor, tabs] = prove(scenarioRun([armorSpec, tabsSpec], { sides: { [armorCase]: both }, invalidReasons: [`failure:${armorCase}/canonical`, `failure:${armorCase}/candidate`] }));
  deepStrictEqual([armor!.execution, armor!.failedAction, armor!.visual, armor!.proofs], [
    "failed-plan", { index: 1, action: "selectTab:Armor", kind: "no-change" }, null, { controls: [], interactions: [] },
  ]);
  deepStrictEqual(armor!.failures, [
    "canonical: 1 selectTab:Armor (no-change): no-change", "canonical: 1 actions not run", "candidate: 1 selectTab:Armor (no-change): no-change", "candidate: 1 actions not run",
  ]);
  strictEqual([isProven(armor!), tabs!.execution].join(), "false,executed");
  const executionFailed = (sides: Partial<Record<"canonical" | "candidate", SideFailure>>, invalidReasons: string[] = []) =>
    prove(scenarioRun([armorSpec, tabsSpec], { sides: { [armorCase]: sides }, invalidReasons }))[0]!;
  const otherKind = executionFailed({ ...both, candidate: { index: 1, kind: "not-found" } });
  const otherAction = executionFailed({ ...both, candidate: { index: 0, kind: "no-change" } });
  const candidateOnly = executionFailed({ candidate: both.candidate });
  const ranOn = executionFailed({ ...both, candidate: { index: 1, kind: "no-change", notRun: 0 } });
  const audited = executionFailed(both, [`capture-without-file:${armorCase}/canonical`]);
  deepStrictEqual([otherKind, otherAction, candidateOnly, ranOn, audited].map((proof) => [proof.execution, proof.failedAction]), Array.from({ length: 5 }, () => ["execution-failed", null]));
});

test("a plan that did not execute keeps the visual outcome of the captures it performed before it stopped", () => {
  const both = { canonical: { index: 1, kind: "no-change" as const }, candidate: { index: 1, kind: "no-change" as const } };
  const differing = [`${tabsCase}/lifestyle`];
  const tabs = (options: Parameters<typeof scenarioRun>[1]) => prove(scenarioRun([armorSpec, tabsSpec], options))[1]!;
  const failedPlan = tabs({ sides: { [tabsCase]: both }, differing });
  deepStrictEqual([failedPlan.execution, failedPlan.visual], ["failed-plan", { outcome: "finding", differing: ["lifestyle"] }]);
  deepStrictEqual(tabs({ sides: { [tabsCase]: both } }).visual, { outcome: "clear", differing: [] });
  const candidateOnly = tabs({ sides: { [tabsCase]: { candidate: both.candidate } }, differing });
  deepStrictEqual([candidateOnly.execution, candidateOnly.visual], ["execution-failed", { outcome: "finding", differing: ["lifestyle"] }]);
  // Nothing was compared: no capture came before the failure.
  const first = { canonical: { index: 0, kind: "timeout" as const }, candidate: { index: 0, kind: "timeout" as const } };
  deepStrictEqual([tabs({ sides: { [tabsCase]: first } }).execution, tabs({ sides: { [tabsCase]: first } }).visual], ["failed-plan", null]);
});

test("a startup failure is reported in the runner's words", () => {
  const startup = "startup: FileNotFoundException: no app";
  const [armor] = prove(scenarioRun([armorSpec, tabsSpec], { startup: { [armorCase]: startup }, invalidReasons: [`failure:${armorCase}/candidate`] }));
  deepStrictEqual([armor!.execution, armor!.failures, armor!.visual], ["execution-failed", [`candidate: ${startup}`, "candidate: 3 actions not run"], null]);
});

test("a capture the auditor found without its file makes the scenario execution-failed", () => {
  const [armor, tabs] = prove(scenarioRun([armorSpec, tabsSpec], { invalidReasons: [`capture-without-file:${armorCase}/canonical`] }));
  deepStrictEqual([armor!.execution, armor!.failures, armor!.visual], ["execution-failed", [`coverage: capture-without-file:${armorCase}/canonical`], { outcome: "clear", differing: [] }]);
  strictEqual(tabs!.execution, "executed");
});

test("a scenario the run's coverage lacks is a setup error", () => {
  throws(() => proveScenarios({
    runFolder: scenarioRun([armorSpec]), inventory, scope, baseline: manifestWith(observedBefore), scenarios: [plan[0]!, { name: "build-Alpha@x", mode: "build", captures: ["x"] }],
    provedControls: new Set(), provedInteractions: new Set(),
  }), SetupError);
});

const actions = [{ type: "selectTab" as const, name: "Armor" }, { type: "capture" as const, name: "armor" }];

function entry(name: string, overrides: Partial<RegistryEntry> = {}): RegistryEntry {
  return {
    case: `build-Alpha@${name}`, fixtureCase: "build-Alpha", mode: "build", scenario: name, fixture: "../fixtures/Alpha.chum", actions,
    actionsSha256: actionsSha256("build-Alpha", actions), target: "frmCreate/tabStreetGear/tabArmor", sourceSha256: inventory.sourceSha256,
    proofs: { controls: ["frmCreate.lblArmorCost"], interactions: [] }, visual: { outcome: "clear", differing: [] },
    provenance: { thread: "disc-1", runId: "20261003T120000Z-0000aaaa", records: ["disc-1/scenario/1"] }, admittedUtc: "2026-10-03T12:00:00.000Z", ...overrides,
  };
}

test("scenario names are the target slug and the actions' hash, and a scenario case file loads with its case names", () => {
  const name = scenarioName("frmCreate/tabStreetGear/tabArmor", "build-Alpha", actions);
  strictEqual(name, `frmcreate-tabstreetgear-tabarmor-${sha256Text(canonicalJson({ target: "frmCreate/tabStreetGear/tabArmor", case: "build-Alpha", actions })).slice(0, 8)}`);
  strictEqual(scenarioName("frmCreate/tabStreetGear/tabArmor-other", "build-Alpha", actions) === name, false);
  strictEqual(scenarioName("frmCreate.tabStreetGearTabs#selection", "build-Alpha", actions).startsWith("frmcreate-tabstreetgeartabs-selection-"), true);
  strictEqual(scenarioName("x".repeat(80), "build-Alpha", actions).length, 48 + 9);
  const root = mkdtempSync(join(tmpdir(), "discovery-cases-"));
  writeFileSync(join(root, "Alpha.chum"), "");
  const caseFile = join(root, "thread", "cases.json");
  writeScenarioCaseFile(caseFile, { startupDelaySeconds: 3, settleMilliseconds: 300 }, [{ fixturePath: join(root, "Alpha.chum"), mode: "build", scenario: "armor", actions }]);
  const planned = planCases(caseFile, [], []).cases;
  deepStrictEqual(planned.map((item) => [item.name, item.actions]), [["build-Alpha@armor", actions]]);
  strictEqual(JSON.parse(readFileSync(caseFile, "utf8")).characters[0].path, "../Alpha.chum");
});

test("the registry admits new scenarios in case order, keeps duplicates out and renders its case file", () => {
  const first = admit(emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 }), [entry("b"), entry("a", { actionsSha256: "f".repeat(64) })]);
  deepStrictEqual(first.registry.entries.map((item) => item.case), ["build-Alpha@a", "build-Alpha@b"]);
  const again = admit(first.registry, [entry("c"), entry("a", { actionsSha256: "e".repeat(64) })]);
  deepStrictEqual([again.admitted, again.duplicates], [[], ["build-Alpha@c", "build-Alpha@a"]]);
  const refreshed = admit(first.registry, [entry("b", { sourceSha256: "9".repeat(64), proofs: { controls: ["frmCreate.lblArmorAvail"], interactions: [] } })]);
  deepStrictEqual([refreshed.admitted, refreshed.duplicates], [["build-Alpha@b"], []]);
  deepStrictEqual(refreshed.registry.entries.map((item) => [item.case, item.sourceSha256.slice(0, 1)]), [["build-Alpha@a", "a"], ["build-Alpha@b", "9"]]);
  const rendered = renderCaseFile(first.registry);
  deepStrictEqual(rendered.characters.map((item) => [item.scenario, item.path, item.mode]), [["a", "../fixtures/Alpha.chum", "build"], ["b", "../fixtures/Alpha.chum", "build"]]);
  deepStrictEqual([rendered.buildActions, rendered.careerActions, rendered.sequences, rendered.startupDelaySeconds], [[], [], {}, 3]);
});

test("reading the registry checks its schema, order and case file; what it proved counts only for its source", () => {
  const root = mkdtempSync(join(tmpdir(), "discovery-registry-"));
  const paths = registryPaths(root);
  strictEqual(readRegistry(paths), null);
  const registry = admit(emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 }), [entry("a")]).registry;
  writeRegistry(paths, registry);
  deepStrictEqual(readRegistry(paths), registry);
  deepStrictEqual(provedFor(registry, inventory.sourceSha256).controls, new Set(["frmCreate.lblArmorCost"]));
  deepStrictEqual(provedFor(registry, "0".repeat(64)).controls.size, 0);
  const caseText = readFileSync(paths.caseFile, "utf8");
  writeFileSync(paths.caseFile, caseText.replace("\"Armor\"", "\"Weapons\""));
  throws(() => readRegistry(paths), (error: Error) => error instanceof SetupError && /differs from the rendering/.test(error.message));
  writeFileSync(paths.caseFile, caseText);
  writeFileSync(paths.registry, JSON.stringify({ ...registry, entries: [{ ...registry.entries[0], target: "" }] }));
  throws(() => readRegistry(paths), (error: Error) => error instanceof SetupError && /is invalid/.test(error.message));
  writeFileSync(paths.registry, JSON.stringify({ ...registry, entries: [registry.entries[0], registry.entries[0]] }));
  throws(() => readRegistry(paths), (error: Error) => error instanceof SetupError && /once each in order/.test(error.message));
  const lone = registryPaths(mkdtempSync(join(tmpdir(), "discovery-registry-")));
  writeRegistry(lone, registry);
  writeFileSync(lone.caseFile, "");
  throws(() => readRegistry({ ...lone, caseFile: join(root, "missing.json") }), (error: Error) => error instanceof SetupError && /missing/.test(error.message));
});
