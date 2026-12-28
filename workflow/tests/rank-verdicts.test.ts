import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { writeAhead } from "../src/discovery/ahead.js";
import type { DiscoveryDocument } from "../src/discovery/discovery-document.js";
import { discoveryPaths } from "../src/discovery/discovery-paths.js";
import { getRecord } from "../src/evals/eval-record.js";
import { measurableRecords } from "../src/tuning/auto-dataset.js";
import { alphaCharacter, baselineThread, discoveryHarness,fixtureCase, formTree, threadOf, type Harness, type Reply } from "./discovery-harness.js";

const skills = "frmCreate/tabRanks";
const selection = "frmCreate.tabAllPages#selection";
const act = (type: string, fields: Record<string, unknown> = {}) => ({ type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields });
const plan = {
  case: fixtureCase, expect: [],
  actions: [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })],
};

/** Agents whose rank job ranks exactly the targets its context holds, noting them; trees that never show the Skills page. */
async function judging(feasibility: "feasible" | "infeasible"): Promise<{ harness: Harness; asked: string[][] }> {
  const asked: string[][] = [];
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => {
    if (job.kind !== "rank") return { answer: { outcome: "plan", reason: "Select Skills.", plan } };
    const context = JSON.parse(readFileSync(join(job.workspace.folder, "context.json"), "utf8")) as { targets: { id: string }[] };
    const ids = context.targets.map((target) => target.id);
    asked.push([...ids].sort());
    return { answer: { rankings: ids.map((id) => ({ targetId: id, score: id === skills ? 0.9 : 0.5, feasibility, case: fixtureCase, reason: `rank job ${asked.length} judged ${id}` })) } };
  }, () => formTree("Common"));
  return { harness, asked };
}

/** Runs one more discovery on the harness and reads its document. */
async function discover(harness: Harness): Promise<DiscoveryDocument> {
  const before = harness.lines.length;
  strictEqual(await harness.run({ targets: 1 }), 0, harness.lines.slice(before).join("\n"));
  return JSON.parse(readFileSync(join(harness.out, "out", "discovery", "threads", threadOf(harness.lines.slice(before)), "discovery.json"), "utf8")) as DiscoveryDocument;
}

const reasons = (document: DiscoveryDocument) => (document.rank.rankings as { targetId: string; reason: string }[]).map((item) => [item.targetId, item.reason]);

test("a later discovery judges only the target attempted since", async () => {
  const { harness, asked } = await judging("feasible");
  const first = await discover(harness);
  deepStrictEqual([asked, first.targets.selected], [[[selection, skills]], [skills]]);

  const second = await discover(harness);
  deepStrictEqual(asked[1], [skills]);
  deepStrictEqual(second.targets.selected, [selection]);
  deepStrictEqual(reasons(second), [[selection, `rank job 1 judged ${selection}`], [skills, `rank job 2 judged ${skills}`]]);
  // The second rank did not judge the target the second discovery ran, so that scenario says nothing about its record.
  strictEqual((await getRecord(harness.store, "rank", second.rank.record!)).labels.discovery?.outcome, "untested");
  deepStrictEqual((await measurableRecords(harness.store, "rank")).map((record) => record.recordId), [first.rank.record]);

  await discover(harness);
  deepStrictEqual(asked[2], [selection]);
});

test("a rank written ahead judges what is not carried over, and its verdicts are stored under the keys it was written with", async () => {
  const { harness, asked } = await judging("feasible");
  await discover(harness);
  const options = harness.resolveOptions({
    from: baselineThread, targets: 1, onlyTargets: [], onlyCase: null, caseFile: null, settingsOverlay: null, threshold: null, canonicalCache: null, liveCanonical: true, unattended: false,
  });

  await writeAhead(harness.runner, discoveryPaths(harness.out), "disc-wf-2", options);
  await harness.runner.start("disc-wf-2", options);
  deepStrictEqual(asked.slice(1), [[skills]]);

  // The verdict taken from the writer holds for the next discovery; only the target tried since is judged.
  await discover(harness);
  deepStrictEqual(asked.slice(2), [[selection]]);
});

test("a discovery with nothing new to judge runs no rank job, and a changed fixture has everything judged again", async () => {
  const { harness, asked } = await judging("infeasible");
  await discover(harness);

  const second = await discover(harness);
  strictEqual(asked.length, 1);
  deepStrictEqual([second.rank.status, second.rank.records, second.targets.selected, second.attempts!.infeasible], ["done", [], [], [selection, skills]]);
  deepStrictEqual(reasons(second), [[selection, `rank job 1 judged ${selection}`], [skills, `rank job 1 judged ${skills}`]]);

  writeFileSync(join(harness.root, "parity", "fixtures", "characters", "Alpha.chum"), alphaCharacter.replace("<karma>25<", "<karma>26<"));
  await discover(harness);
  deepStrictEqual(asked[1], [selection, skills]);
});
