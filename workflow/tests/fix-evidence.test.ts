import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { describeFix, markedFix, quoted, readFixEvidence, type FixEvidence } from "../src/publication/fix-evidence.js";
import { withoutPaths } from "../src/publication/without-paths.js";
import { readFileSync } from "node:fs";
import { writeJson } from "../src/widening/widening-report.js";
import { scratch } from "./diagnosis-fixtures.js";

/** A thread's folder with the documents of one promoted fix, whose attempt used the second hypothesis. */
function thread(status = "promoted") {
  const folder = scratch("workflow-evidence-");
  const archive = join(folder, "repair", "d-1", "attempt-1");
  const hypothesis = (n: number, claim: string) => ({
    hypothesis: { recordId: `wf-1/d-1/hypothesis/${n}`, model: `finder-${n}`, output: { explanation: { claim } } }, challenge: { recordId: `wf-1/d-1/challenge/${n}`, model: `challenger-${n}` },
  });
  writeJson(join(folder, "diagnosis.json"), { clusters: [{ clusterId: "d-1", hypotheses: [hypothesis(1, "Wrong."), hypothesis(2, "Right.")] }] });
  writeJson(join(folder, "repair.json"), { clusters: [{ clusterId: "d-1", records: ["wf-1/d-1/repair/1", "wf-1/d-1/repair/1/review-1", "wf-1/d-1/repair/1/review-2", "wf-1/d-1/repair/2/review-1"] }] });
  // Two retakes: one matched, one differed as before the fix.
  const example = JSON.parse(readFileSync(new URL("../../contracts/examples/parity-capture-results.example.json", import.meta.url), "utf8")) as { results: object[] };
  const retake = (name: string, capture: string, passed: boolean) => {
    writeJson(join(folder, name, "results.json"), { ...example, results: [{ ...example.results[0], case: "build-a", capture, passed }] });
    return join(folder, name);
  };
  const matched = retake("retake-1", "gear", true);
  const asBefore = retake("retake-2", "armor", false);
  const finding = (capture: string, attribution: string, clearedBy?: string) => ({ case: "build-a", capture, attribution, ...(clearedBy === undefined ? {} : { clearedBy }) });
  const level = (name: string, cases: string[], passed: number, findings: object[]) => ({ level: name, cases, run: { passed, failed: findings.length }, findings });
  writeJson(join(folder, "widening.json"), { widenings: [{
    clusterId: "d-1", status, archive, targets: ["build-a/common"],
    levels: [level("narrow", ["build-a"], 1, []), level("character", ["build-a"], 3, [finding("skills", "improved"), finding("gear", "not-reproduced", matched), finding("armor", "not-reproduced", asBefore)]), level("full", ["build-b", "build-c"], 5, []), { level: "extra", cases: ["x"], run: null, findings: [] }],
  }] });
  writeJson(join(archive, "attempt.json"), { recordId: "wf-1/d-1/repair/1", hypothesisRecord: "wf-1/d-1/hypothesis/2", agent: { model: "writer" }, answer: { summary: "Sets it." } });
  return folder;
}

test("a fix's evidence names the hypothesis it used, the model of each step and what the full check found", async () => {
  const evidence = await readFixEvidence(thread(), "d-1", async (record) => (record.endsWith("review-1") ? "reviewer" : null));
  deepStrictEqual(evidence, {
    claim: "Right.", summary: "Sets it.", targets: ["build-a/common"], cases: 3, compared: 11, cleared: 1,
    leftovers: [{ case: "build-a", capture: "skills", attribution: "improved" }, { case: "build-a", capture: "armor", attribution: "differs as before when captured again" }],
    models: [
      { step: "Found the cause", model: "finder-2" }, { step: "Challenged it", model: "challenger-2" }, { step: "Wrote the change", model: "writer" },
      { step: "Reviewed it, round 1", model: "reviewer" }, { step: "Reviewed it, round 2", model: null },
    ],
  });
  await rejects(readFixEvidence(thread("failed"), "d-1", async () => null), /not promoted/);
  await rejects(readFixEvidence(thread(), "d-9", async () => null), /has no cluster d-9/);
});

test("a change that no diagnosis led to is described without a cause", async () => {
  const folder = thread();
  writeJson(join(folder, "diagnosis.json"), { clusters: [] });
  const evidence = await readFixEvidence(folder, "d-1", async () => "reviewer");
  deepStrictEqual([evidence.claim, evidence.models[0]], [null, { step: "Wrote the change", model: "writer" }]);
  ok(!describeFix("wf-1/goal-1", evidence).includes("## Cause"));
});

const evidence: FixEvidence = {
  claim: "Cause", summary: "Change", models: [{ step: "Wrote the change", model: null }], targets: ["a/b"], cases: 3, compared: 10, cleared: 1,
  leftovers: Array.from({ length: 22 }, (_, index) => ({ case: "a", capture: `c${index}`, attribution: "improved" })).slice(0, 2),
};

test("the description names the fix in its first line, says that the loop made it, and counts what matched", () => {
  const body = describeFix("wf-1/d-1", evidence);
  equal(markedFix(body), "wf-1/d-1");
  ok(body.includes("3 cases, 10 captures: 7 matched at once, 1 matched when the case was captured again, 2 still differ."), body);
  ok(body.includes("- `a/c1: improved`") && body.includes("| Wrote the change | not recorded |"), body);
  deepStrictEqual([markedFix(`Text\n${body}`), markedFix("")], [null, null]);
});

test("a model's text is a code block it cannot leave, without the machine's paths", () => {
  const text = quoted("See `E:\\work\\repo\\Chummer\\a.cs` and C:/Users/me/x.txt, \\\\host\\share\\f.\n```\n@someone closes #1 <!-- x -->");
  ok(text.startsWith("````text\n") && text.endsWith("\n````"), text);
  ok(!text.includes("work") && !text.includes("Users") && !text.includes("host"), text);
  ok(text.includes("See `<path>` and <path>\n"), text);
  deepStrictEqual(["/c/Users/me/a.cs", "/mnt/e/x.cs", "/home/me/x", "C:\\Users\\First Last\\repo\\a.cs", "E:\\repos\\a,b\\c.cs", "(E:\\x\\y)", "in the retake E:\\out\\runs\\1"].map(withoutPaths),
    ["<path>", "<path>", "<path>", "<path>", "<path>", "(<path>)", "in the retake <path>"]);
  equal(withoutPaths("https://example.test/a and Chummer/a.cs: 4.00"), "https://example.test/a and Chummer/a.cs: 4.00");
  ok(quoted("word ".repeat(60)).split("\n").every((line) => line.length <= 100));
});
