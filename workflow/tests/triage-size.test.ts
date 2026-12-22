import { deepStrictEqual, equal, ok, throws } from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { ReportRow } from "../../contracts/generated/typescript/parity-compare-report.js";
import { sealContext } from "../src/diagnosis/context.js";
import type { Explanation } from "../src/diagnosis/job-schemas.js";
import { challengePrompt, hypothesisPrompt, sizedPromptVersion } from "../src/diagnosis/prompts.js";
import { SetupError } from "../src/host/setup-error.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import { clusterMembers } from "../src/triage/clusters.js";
import { assignIdentities } from "../src/triage/identity.js";
import { differingBand, sizeMember } from "../src/triage/size-change.js";
import { TriageDocumentSchema } from "../src/triage/triage-document.js";
import { runTriage } from "../src/triage/triage.js";
import { readPng } from "../src/widening/png-pixels.js";
import { plannedCase, readReport, runFolders, scratch } from "./diagnosis-fixtures.js";
import { encodePng } from "./widening-fixtures.js";

/** An image whose rows are each one grey, so a row is told apart by its value. */
function rows(width: number, values: readonly number[]): Buffer {
  return encodePng(width, values.length, 1, values.flatMap((value) => Array.from({ length: width }, () => value)));
}

/** A window: a title bar of `title` rows over a body of `body` rows; `changed` body rows look different. */
const windowRows = (title: number, body: number, changed: readonly number[] = []) => [
  1, 2, ...Array.from({ length: title }, () => 50), ...Array.from({ length: body }, (_, row) => (changed.includes(row) ? 200 : 100 + (row % 50))),
];

function sizeRow(folder: string, name: string, capture: string, canonical: Buffer, candidate: Buffer): ReportRow {
  const path = (side: string) => `captures/${name}/${side}/${capture}.png`;
  for (const [side, bytes] of [["canonical", canonical], ["candidate", candidate]] as const) {
    mkdirSync(dirname(join(folder, path(side))), { recursive: true });
    writeFileSync(join(folder, path(side)), bytes);
  }
  return {
    case: name, characterFile: `${name}.chum`, mode: "build", capture, status: "size-mismatch", difference: 1, discrepancies: [],
    canonicalCapture: path("canonical"), candidateCapture: path("candidate"),
  };
}

test("captures with the same change of size in the same band of rows are one cluster, whatever their own size", () => {
  const folder = scratch();
  const member = (name: string, canonical: Buffer, candidate: Buffer) => sizeMember(sizeRow(folder, name, "prompt", canonical, candidate), folder);
  const clusters = clusterMembers([
    member("small", rows(20, windowRows(10, 40)), rows(20, windowRows(15, 40))),
    member("large", rows(60, windowRows(10, 200)), rows(60, windowRows(15, 200))),
    // The same change of size, but the body differs too.
    member("body", rows(20, windowRows(10, 40)), rows(20, windowRows(15, 40, [30]))),
    member("wide", rows(30, windowRows(10, 40)), rows(27, windowRows(15, 40))),
    member("wide-large", rows(50, windowRows(10, 90)), rows(47, windowRows(15, 90))),
    member("lower", rows(20, windowRows(15, 40)), rows(20, windowRows(10, 40))),
  ]);
  deepStrictEqual(clusters.map((cluster) => [cluster.imageHash, cluster.members.map((item) => item.case)]), [
    ["size:+0,+5", ["small", "large"]], ["size:+0,+5", ["body"]], ["size:-3,+5", ["wide", "wide-large"]], ["size:+0,-5", ["lower"]],
  ]);
  const [small] = clusters[0]!.members;
  deepStrictEqual(small!.size, { canonical: { width: 20, height: 52 }, candidate: { width: 20, height: 57 } });
  // The rows equal from the top and from the bottom leave no canonical row: the title's rows are alike, only their number differs.
  deepStrictEqual(small!.core, { x: 0, y: 12, width: 20, height: 0 });
  equal(small!.differingPixels > 0, true);
  throws(() => sizeMember({ ...sizeRow(folder, "lost", "prompt", rows(2, [1]), rows(2, [1, 2])), candidateCapture: undefined } as unknown as ReportRow, folder), SetupError);
});

test("the differing band ends where the captures are equal from the bottom", () => {
  const folder = scratch();
  const read = (name: string, bytes: Buffer) => {
    writeFileSync(join(folder, name), bytes);
    return readPng(join(folder, name));
  };
  const canonical = read("a.png", rows(4, [1, 2, 3, 4, 5, 6]));
  deepStrictEqual(differingBand(canonical, read("b.png", rows(4, [1, 9, 9, 9, 4, 5, 6]))), { x: 0, y: 1, width: 4, height: 2 });
  deepStrictEqual(differingBand(canonical, read("c.png", rows(5, [1, 2, 3, 4, 5, 6]))), { x: 0, y: 0, width: 4, height: 6 });
});

test("a size difference keeps its identity in a later thread", async () => {
  const folder = scratch();
  const store = new SqliteStore(":memory:");
  const found = (name: string, title: number) => clusterMembers([sizeMember(sizeRow(folder, name, "prompt", rows(20, windowRows(title, 40)), rows(20, windowRows(title + 5, 40))), folder)]);
  const [first] = await assignIdentities(found("a", 10), store, "t1", new Date());
  deepStrictEqual(await assignIdentities(found("b", 12), store, "t2", new Date()), [{ id: first!.id, known: true }]);
  const [far] = await assignIdentities(found("c", 30), store, "t2", new Date());
  deepStrictEqual([far!.known, far!.id === first!.id], [false, false]);
  store.close();
});

test("triage clusters size differences instead of listing them apart, and their context holds both whole captures", async () => {
  const root = scratch();
  const folders = runFolders(root, [{ case: "build-alpha", capture: "skills", x: 100 }, { case: "career-beta", capture: "skills", x: 100 }]);
  for (const [name, folder] of Object.entries(folders)) {
    const reportFile = join(folder, "compare", "report.json");
    const report = JSON.parse(readFileSync(reportFile, "utf8"));
    report.discrepancies = [];
    report.rows = [sizeRow(folder, name, "skills", rows(20, windowRows(10, 40)), rows(20, windowRows(15, 40)))];
    report.completeness.entries = [];
    writeFileSync(reportFile, JSON.stringify(report));
  }
  const plan = [plannedCase(root, "alpha"), plannedCase(root, "beta", "career")];
  const steps = Object.fromEntries(Object.entries(folders).map(([name, runFolder]) => [name, { case: name, status: 1 as const, runFolder, key: "k", reusedFrom: null }]));
  const summary = await runTriage({ threadId: "t1", plan, captures: steps, compares: steps }, new SqliteStore(":memory:"), join(root, "thread"), new Date());
  deepStrictEqual([summary.clusters, summary.discrepancies, summary.otherFindings], [1, 2, 0]);
  const triage = TriageDocumentSchema.parse(JSON.parse(readFileSync(summary.path, "utf8")));
  const sealed = await sealContext({
    triage, clusterId: triage.clusters[0]!.id, cases: plan, readReport, candidate: "candidate-hash",
    snapshot: { folder: join(root, "source"), identity: "s".repeat(64), compiledIdentity: "c".repeat(64), commit: "c".repeat(40), files: 3 },
  }, join(root, "context"));
  const [member] = sealed.manifest.members;
  deepStrictEqual(member!.size, { canonical: { width: 20, height: 52 }, candidate: { width: 20, height: 57 } });
  deepStrictEqual(member!.canonicalOcr, { status: "size-differs", text: null });
  const evidence = readPng(join(root, "context", member!.candidateCrop));
  deepStrictEqual([evidence.width, evidence.height], [20, 57]);

  const paths = { contextFolder: "context", snapshotFolder: "source", compiledFolders: ["Chummer"] };
  const prompt = hypothesisPrompt(sealed.manifest, paths);
  ok(prompt.startsWith("PROMPT_VERSION=hypothesis-v2+size-v1\n") && prompt.includes("SIZE DIFFERENCE:"));
  const challenge = challengePrompt(sealed.manifest, {} as Explanation, paths);
  ok(challenge.startsWith("PROMPT_VERSION=challenge-v2+size-v1\n") && challenge.includes("SIZE DIFFERENCE:"));
  const { size: _, ...plain } = member!;
  const other = { ...sealed.manifest, members: [plain] };
  equal(sizedPromptVersion("review-v1", other), "review-v1");
  ok(!hypothesisPrompt(other, paths).includes("SIZE DIFFERENCE"));
});
