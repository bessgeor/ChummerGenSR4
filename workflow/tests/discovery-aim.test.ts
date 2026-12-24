import { deepStrictEqual, match, ok, strictEqual, throws } from "node:assert/strict";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { AgentJob } from "../src/agents/agent-job.js";
import { readAttempts, writeAttempts } from "../src/discovery/attempts.js";
import { readCharacterFacts } from "../src/discovery/character-facts.js";
import { parseDiscoverArguments } from "../src/discovery/discover-arguments.js";
import type { RankContext, ScenarioContext } from "../src/discovery/discovery-context.js";
import type { DiscoveryDocument } from "../src/discovery/discovery-document.js";
import type { Plan } from "../src/discovery/job-schemas.js";
import { registryPaths } from "../src/discovery/registry.js";
import { SetupError } from "../src/host/setup-error.js";
import { aimedTargets } from "../src/discovery/discovery-service.js";
import type { Target } from "../src/discovery/targets.js";
import { alphaCharacter, baselineThread, discoveryHarness, discoveryRepository, fixtureCase, formTree, threadOf, type Reply } from "./discovery-harness.js";
import { scratch } from "./inventory-fixtures.js";

const skills = "frmCreate/tabSkills";
const selection = "frmCreate.tabCharacterTabs#selection";
const fixturesFolder = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "parity", "fixtures", "characters");
const act = (type: string, fields: Record<string, unknown> = {}) => ({ type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields });
const planOn = (caseName: string): Plan => ({
  case: caseName, expect: [],
  actions: [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })] as Plan["actions"],
});
const ranking = (targetId: string, score: number) => ({ targetId, score, feasibility: "feasible", case: null, reason: "A scenario of these actions shows it." });
const alphaFacts = { mode: "build", karma: 25, nuyen: 1500, buildMethod: "Karma", buildPoints: 400, magicEnabled: true, resonanceEnabled: false };

function folderOf(out: string, lines: readonly string[]): string {
  return join(out, "out", "discovery", "threads", threadOf(lines));
}

function documentOf(out: string, lines: readonly string[]): DiscoveryDocument {
  return JSON.parse(readFileSync(join(folderOf(out, lines), "discovery.json"), "utf8")) as DiscoveryDocument;
}

function contextOf<T extends RankContext | ScenarioContext>(out: string, lines: readonly string[], folder: string): T {
  return JSON.parse(readFileSync(join(folderOf(out, lines), folder, "context.json"), "utf8")) as T;
}

test("the facts of a character file come from the elements under its root, also from the app's UTF-16 files", () => {
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "Шпала - карьера.chum")), {
    mode: "career", karma: 12, nuyen: 11025, buildMethod: "BP", buildPoints: 400, magicEnabled: true, resonanceEnabled: false, metatype: "Elf", initiationPageShown: true,
  });
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "technotest - career.chum")), {
    mode: "career", karma: 1, nuyen: 60, buildMethod: "BP", buildPoints: 400, magicEnabled: false, resonanceEnabled: true, metatype: "Elf", initiationPageShown: true,
  });
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "Diego_v_alpha2_by_bessgeor.chum")), {
    mode: "build", karma: 0, nuyen: 0, buildMethod: "BP", buildPoints: 400, magicEnabled: true, resonanceEnabled: false, metatype: "Elf", initiationPageShown: false,
  });
  const folder = scratch();
  // A nested <bp> before the root's own one is not the character's build points.
  writeFileSync(join(folder, "alpha.chum"), alphaCharacter);
  deepStrictEqual(readCharacterFacts(join(folder, "alpha.chum")), alphaFacts);
  writeFileSync(join(folder, "nested.chum"), "<character><karma>3</karma><created>True</created><nuyen>1</nuyen><buildmethod>BP</buildmethod><magenabled>False</magenabled><resenabled>False</resenabled><gear><bp>7</bp></gear></character>");
  throws(() => readCharacterFacts(join(folder, "nested.chum")), (error: Error) => error instanceof SetupError && /nested\.chum has no <bp> under its root element/.test(error.message));
  writeFileSync(join(folder, "odd.chum"), "<character><karma>2.5</karma><created>True</created><nuyen>1</nuyen><bp>1</bp><magenabled>False</magenabled><resenabled>False</resenabled></character>");
  throws(() => readCharacterFacts(join(folder, "odd.chum")), (error: Error) => error instanceof SetupError && /<karma>2\.5<\/karma>, which is not a whole number/.test(error.message));
  writeFileSync(join(folder, "flag.chum"), "<character><karma>2</karma><created>yes</created><nuyen>1</nuyen><bp>1</bp><magenabled>False</magenabled><resenabled>False</resenabled></character>");
  throws(() => readCharacterFacts(join(folder, "flag.chum")), (error: Error) => error instanceof SetupError && /<created>yes<\/created>, which is neither True nor False/.test(error.message));
});

test("the rank and scenario contexts show each fixture case's facts, and the prompts say what they are", async () => {
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => (job.kind === "rank"
    ? { answer: { rankings: [ranking(skills, 0.9), ranking(selection, 0.5)] } }
    : { answer: { outcome: "plan", reason: "Select Skills.", plan: planOn(fixtureCase) } }));
  strictEqual(await harness.run({ targets: 1 }), 0, harness.lines.join("\n"));
  const rank = contextOf<RankContext>(harness.out, harness.lines, "rank");
  const scenario = contextOf<ScenarioContext>(harness.out, harness.lines, "scenario-1");
  deepStrictEqual([rank.schemaVersion, rank.fixtures.map((fixture) => [fixture.case, fixture.facts])], [6, [[fixtureCase, alphaFacts]]]);
  deepStrictEqual(scenario.fixtures.map((fixture) => [fixture.case, fixture.facts]), [[fixtureCase, alphaFacts]]);
  for (const call of harness.agents.calls) {
    match(call.prompt, /fixtures\[\]\.facts what it says: the mode it was saved in, its karma and nuyen, its build method and the/);
    match(call.prompt, /"facts": \{\s+"mode": "build",\s+"karma": 25,\s+"nuyen": 1500,\s+"buildMethod": "Karma",\s+"buildPoints": 400,\s+"magicEnabled": true,\s+"resonanceEnabled": false\s+\}/);
  }
});

test("--target ranks and selects only the named targets and keeps their attempts and the others'", async () => {
  const repository = await discoveryRepository();
  const earlier = { outcome: "no-new-proof" as const, thread: "disc-earlier", attemptedUtc: "2026-10-01T12:00:00Z" };
  const other = { outcome: "abstained" as const, thread: "disc-earlier", attemptedUtc: "2026-10-01T12:00:00Z" };
  const manifest = join(repository.paths.threadFolder(baselineThread), "inventory", "coverage-manifest.json");
  const sourceSha256 = (JSON.parse(readFileSync(manifest, "utf8")) as { sourceSha256: string }).sourceSha256;
  writeAttempts(registryPaths(repository.root).attempts, { schemaVersion: 1, sources: { [sourceSha256]: { [selection]: [earlier], [skills]: [other] } } });

  // The rank answers for the named target alone: a ranking of another target would be one of no target of its context.
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => (job.kind === "rank"
    ? { answer: { rankings: [ranking(selection, 0.4)] } }
    : { answer: { outcome: "plan", reason: "Select Skills.", plan: planOn(fixtureCase) } }), (_, capture) => formTree(capture === "common" ? "Common" : "Skills"), { repository });
  strictEqual(await harness.run({ onlyTargets: [selection], targets: 1 }), 0, harness.lines.join("\n"));
  const rank = contextOf<RankContext>(harness.out, harness.lines, "rank");
  deepStrictEqual([rank.targets.map((target) => target.id), rank.attempts], [[selection], { [selection]: [earlier] }]);
  deepStrictEqual(harness.agents.calls.map((call) => call.label), ["rank", `scenario ${selection}`]);
  const document = documentOf(harness.out, harness.lines);
  deepStrictEqual([document.targets.count, document.targets.selected], [2, [selection]]);
  deepStrictEqual(contextOf<ScenarioContext>(harness.out, harness.lines, "scenario-1").attempts, [earlier]);
  ok(harness.lines.includes(`Discovery: aimed at ${selection}.`), harness.lines.join("\n"));
  // The new attempt joins the named target's earlier one; the other target's attempt stays.
  const after = readAttempts(registryPaths(repository.root).attempts).sources[sourceSha256]!;
  deepStrictEqual([after[selection]!.map((attempt) => attempt.thread), after[skills]], [["disc-earlier", threadOf(harness.lines)], [other]]);
});

test("the facts of a character with optional rules name the rules its settings file turns on", () => {
  const technomancer = readCharacterFacts(join(fixturesFolder, "technomancer_optional.chum"));
  strictEqual(technomancer.initiationPageShown, true);
  for (const rule of ["allowskilldicerolling", "alternatecomplexformcost", "armordegredation", "breakskillgroupsincreatemode"]) ok(technomancer.rulesOn!.includes(rule), rule);
  ok(!technomancer.rulesOn!.includes("allowbiowaresuites"));
  strictEqual(readCharacterFacts(join(fixturesFolder, "ai_optional.chum")).metatype, "Metasapient A.I.");
  const mage = readCharacterFacts(join(fixturesFolder, "mage_karma_optional.chum"));
  deepStrictEqual([mage.buildMethod, mage.initiationPageShown], ["Karma", true]);
  strictEqual(readCharacterFacts(join(fixturesFolder, "ai_optional_career.chum")).initiationPageShown, false);
  const folder = scratch();
  writeFileSync(join(folder, "lost.chum"), alphaCharacter.replace("<karma>", "<settings>none.xml</settings><karma>"));
  throws(() => readCharacterFacts(join(folder, "lost.chum")), (error: Error) => error instanceof SetupError && /names the settings file none\.xml, which is not in/.test(error.message));
});

test("--case shows the jobs only that fixture case, so a plan on another case is no usable answer", async () => {
  // A repository whose case file has a second build case, build-Gamma, with one of the app's own character files.
  const withGamma = async () => {
    const repository = await discoveryRepository();
    copyFileSync(join(fixturesFolder, "Diego_v_alpha2_by_bessgeor.chum"), join(repository.root, "parity", "fixtures", "characters", "Gamma.chum"));
    const caseFile = join(repository.root, "parity", "cases", "characters.json");
    const cases = JSON.parse(readFileSync(caseFile, "utf8")) as { characters: { path: string; mode: string }[] };
    cases.characters.push({ path: "../fixtures/characters/Gamma.chum", mode: "build" });
    writeFileSync(caseFile, JSON.stringify(cases));
    return repository;
  };
  const reply = (caseName: string) => (job: AgentJob<unknown>): Reply => (job.kind === "rank"
    ? { answer: { rankings: [ranking(skills, 0.9), ranking(selection, 0.5)] } }
    : { answer: { outcome: "plan", reason: "Select Skills.", plan: planOn(caseName) } });

  const harness = await discoveryHarness(reply("build-Gamma"), undefined, { repository: await withGamma() });
  strictEqual(await harness.run({ onlyCase: "build-Gamma", targets: 1 }), 0, harness.lines.join("\n"));
  const gammaFacts = {
    mode: "build", karma: 0, nuyen: 0, buildMethod: "BP", buildPoints: 400, magicEnabled: true, resonanceEnabled: false, metatype: "Elf", initiationPageShown: false,
  };
  deepStrictEqual(contextOf<RankContext>(harness.out, harness.lines, "rank").fixtures.map((fixture) => [fixture.case, fixture.facts]), [["build-Gamma", gammaFacts]]);
  deepStrictEqual(contextOf<ScenarioContext>(harness.out, harness.lines, "scenario-1").fixtures.map((fixture) => fixture.case), ["build-Gamma"]);
  const document = documentOf(harness.out, harness.lines);
  match(document.scenarios[0]!.case!, /^build-Gamma@/);
  ok(harness.lines.includes("Discovery: every plan uses the fixture case build-Gamma; 2 targets of its mode or of no case's form."), harness.lines.join("\n"));

  const repository = await withGamma();
  const elsewhere = await discoveryHarness(reply(fixtureCase), undefined, { repository });
  strictEqual(await elsewhere.run({ onlyCase: "build-Gamma", targets: 1 }), 2, elsewhere.lines.join("\n"));
  const failed = documentOf(elsewhere.out, elsewhere.lines).scenarios[0]!;
  deepStrictEqual([failed.status, failed.failure?.kind, failed.case], ["failed", "invalid_output", null]);
  match(failed.failure!.message, new RegExp(`the case '${fixtureCase}' is not a fixture case`));
  deepStrictEqual(Object.values(readAttempts(registryPaths(repository.root).attempts).sources).map((source) => source[skills]!.at(-1)!.outcome), ["job-failed"]);
});

test("a covered target names the registry's proof, the named targets keep the targets document's order, and --case keeps its mode's targets", () => {
  const target = (id: string, mode: Target["mode"] = "build") => ({ id, mode }) as Target;
  const career = target("frmCareer#cmdImproveBOD_Click", "career");
  const dialog = target("frmSelectQuality#cmdOK_Click", null);
  const targets = [target(skills), career, target(selection), dialog];
  deepStrictEqual(aimedTargets(targets, [], { onlyTargets: [selection, skills] }).map((item) => item.id), [skills, selection]);
  deepStrictEqual(aimedTargets(targets, [], {}), targets);
  throws(() => aimedTargets(targets, ["frmCreate/tabCommon"], { onlyTargets: ["frmCreate/tabCommon", "x"] }), (error: Error) => error instanceof SetupError
    && error.message === "--target: 'frmCreate/tabCommon' is covered: the registry proved all of it for this source; 'x' is no target of the baseline. targets.json of a discovery without --target lists the targets.");
  // A build case shows no career form: its targets are left out, and naming one is a setup error; a dialog's target stays.
  deepStrictEqual(aimedTargets(targets, [], {}, "build").map((item) => item.id), [skills, selection, dialog.id]);
  deepStrictEqual(aimedTargets(targets, [], {}, "career").map((item) => item.id), [career.id, dialog.id]);
  throws(() => aimedTargets(targets, [], { onlyTargets: [career.id, dialog.id] }, "build"), (error: Error) => error instanceof SetupError
    && error.message.startsWith(`--target: '${career.id}' is a target of the career form, which the build case --case names does not open.`));
});

test("an unknown target, an unknown case and a character file without its facts are setup errors before any job or build", async () => {
  const missing = await discoveryRepository();
  writeFileSync(join(missing.root, "parity", "fixtures", "characters", "Alpha.chum"), alphaCharacter.replace("\t<resenabled>False</resenabled>\n", ""));
  for (const [aim, message, repository] of [
    [{ onlyTargets: [selection, "frmCreate#cmdNothing_Click"] }, /--target: 'frmCreate#cmdNothing_Click' is no target of the baseline\./, undefined],
    [{ onlyCase: "build-Nobody" }, /--case names 'build-Nobody', which is no fixture case of .*characters\.json; its cases are: build-Alpha\./, undefined],
    [{}, /Alpha\.chum has no <resenabled> under its root element/, missing],
  ] as const) {
    const harness = await discoveryHarness(() => ({ failure: { kind: "infra", message: "no job may run" } }), undefined, repository === undefined ? {} : { repository });
    strictEqual(await harness.run({ targets: 1, ...aim }), 3, harness.lines.join("\n"));
    ok(harness.lines.some((line) => message.test(line)), harness.lines.join("\n"));
    deepStrictEqual([harness.agents.calls.length, harness.builds.count], [0, 0]);
  }
});

test("--target is repeatable and takes the place of --targets; --case takes one case", () => {
  deepStrictEqual(parseDiscoverArguments(["--from", "wf-1", "--target", "a#b", "--case", "career-X", "--target", "c/-"]), {
    kind: "start", arguments: {
      from: "wf-1", targets: 2, onlyTargets: ["a#b", "c/-"], onlyCase: "career-X", caseFile: null, settingsOverlay: null, threshold: null,
      canonicalCache: null, liveCanonical: false, unattended: false,
    },
  });
  throws(() => parseDiscoverArguments(["--from", "t", "--target", "a", "--targets", "2"]), /--target and --targets contradict each other/);
  throws(() => parseDiscoverArguments(["--from", "t", "--target", "a", "--target", "a"]), /The target 'a' is given twice/);
  throws(() => parseDiscoverArguments(["--from", "t", "--target"]), /Option '--target' needs a value/);
  throws(() => parseDiscoverArguments(["--from", "t", "--case", "a", "--case", "b"]), /Option '--case' is given twice/);
  throws(() => parseDiscoverArguments(["--from", "t", ...Array.from({ length: 11 }, (_, index) => ["--target", `t${index}`]).flat()]), /names 11 targets; at most 10/);
});
