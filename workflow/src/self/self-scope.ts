import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parsePatch } from "../evals/benchmark.js";
import { projectBlockFiles } from "../blocks/block-lists.js";
import { harnessRoot } from "../harness-root.js";
import { readAtStart } from "../host/setup-exit.js";
import { isOwnProject, projectRoot } from "../project-root.js";
import { unpublishable } from "../publication/tuning-evidence.js";
import type { Patch } from "../repair/patch.js";
import { weakenedTests } from "./weakened-tests.js";

const inFolder = (folder: string, names: string) => names.split(" ").map((name) => `workflow/src/${folder}/${name}.ts`);

/**
 * The files of the project's own blocks. A repair is made in the harness's repository, so they are within reach only while the
 * project lies there too.
 */
const blockFiles = readAtStart(() => (isOwnProject(projectRoot) ? projectBlockFiles(harnessRoot, projectRoot) : { judging: [], others: [] }));

/**
 * The files the loop may repair, of its own code and of the project's blocks that judge nothing; every other is out of its reach, a new one too. Not listed is what decides
 * whether a fix, a case, an answer, a prompt, a thread or a repair is good, what counts as covered or different, which
 * model does what, what a job may touch, and what gets published. A file that starts to do so has to leave the list.
 */
export const repairableFiles: readonly string[] = [
  ...inFolder("agents", "claude-api-adapter fallback-agent-runner job-log pooled-agent-runner"),
  ...inFolder("diagnosis", "candidate-source cluster-diagnosis context diagnosis-document diagnosis-service job-folder quota-waiter source-snapshot"),
  ...inFolder("discovery", "discovery-context discovery-document discovery-graph discovery-jobs discovery-paths discovery-runner discovery-service discovery-state known-texts priors"),
  ...inFolder("fixes", "retrieval"),
  ...inFolder("graph", "checkpoint-database checkpointed-thread graph-ended"),
  ...inFolder("graph/stages", "diagnose-stage discovery-stage start-stage"),
  ...inFolder("host", "cpu-pool desktop-lane exclusive-lock interrupt-signal memory-gate pool prefix-lines rename-with-retry scratch-folder stray-apps"),
  ...inFolder("lanes", "agent-lane agent-protocol agent-watch host-lanes lane-conflict lane-pool remote-lane rider-dispatch"),
  ...inFolder("loop", "loop-control loop-monitor thread-pauses"),
  ...inFolder("store", "sqlite-store"),
  ...blockFiles.others,
];

/**
 * A repair, which the loop merges itself; a proposal, which only somebody else may merge; or a new ability, a proposal that
 * also changes the contracts between the parity tools and the program and the tests that say what neither can do.
 */
export type Reach = "repair" | "proposal" | "ability";

/** The folders of the code that judges the loop's work: a change there can only be a proposal. */
export const judgingFolders = "cases coverage diagnosis discovery evals fixes goal graph inventory loop repair steps triage tuning widening".split(" ");

/**
 * What a proposal may change or add besides: the code that judges, and the sources of the parity tools. Not even a proposal
 * reaches the goals, existing tests, the known differences among them, CI, packages, publishing or this folder.
 */
const proposable = new RegExp(`^(?:workflow/src/(?:${judgingFolders.join("|")})/(?:[a-z0-9-]+/)*[a-z0-9-]+\\.ts|parity/src/Parity\\.[A-Za-z]+/(?:[A-Za-z0-9]+/)*[A-Za-z0-9]+\\.cs)$`);

/** What reads a change for the guard below: a change there could blind it, so it is out of every reach. */
const readsChanges = ["workflow/src/repair/patch.ts", "workflow/src/evals/benchmark.ts"];

/** The new tests of a change, in new files, since the existing ones judge it. */
const newTest = /^workflow\/tests\/[a-z0-9-]+\.test\.ts$/;
const newToolFake = /^parity\/tests\/Parity\.Tests\/Fakes\/[A-Za-z0-9]+\.cs$/;
const newToolTest = /^parity\/tests\/Parity\.Tests\/[A-Za-z0-9]+Tests\.cs$/;

/** An ability's further test of the parity tools on windows of its own. It runs on a desktop lane before the ability is proposed, and in CI. */
export const newHostedTest = /^parity\/tests\/Parity\.Hosted\.Tests\/[A-Za-z0-9]+Tests\.cs$/;

const contract = /^contracts\/(?:schemas|examples)\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.json$/;
/** Made from the schemas by the program; CI makes it again and compares. */
const generated = /^contracts\/generated\/(?:csharp|typescript)\/[A-Za-z0-9.-]+\.(?:cs|ts)$/;
export const isContract = (path: string) => contract.test(path) || generated.test(path);

/** The tests an ability may adjust: not the known differences, nor those of the adapter, of the two roots, of the settings, of the engine, of the blocks, of this folder, of the supervisor and of publishing. */
const adjustableTest = /^(?:workflow\/tests\/(?!known-differences|adapter\.|app-names\.|(?:harness|project)-root\.|harness-settings\.|gsd-path[.-]|block-|self-|ability-|supervise-|publication-|committed-|[a-z-]+-(?:publication|evidence)\b)[a-z0-9-]+(?:\.test)?\.ts|parity\/tests\/Parity\.Tests\/(?:Fakes\/)?[A-Za-z0-9]+\.cs)$/;

/** The OpenSpec change of a proposal or an ability: new files in a folder of its own. The specs themselves and other changes are out of reach. */
const recordFile = /^openspec\/changes\/((?:proposal|ability)-[a-z0-9-]+)\/(?:\.openspec\.yaml|(?:proposal|design|tasks|verification)\.md|specs\/[a-z0-9-]+\/spec\.md)$/;
const isRecord = ({ path }: { readonly path: string }) => recordFile.test(path);

export function isChangedTest(file: Patch["files"][number]): boolean {
  return file.change === "modified" && adjustableTest.test(file.path) && /(?:\.test\.ts|Tests\.cs)$/.test(file.path);
}

/** The most lines a change may add and remove, without generated ones and its OpenSpec change. */
export const maximumLines = { repair: 400, proposal: 900, ability: 3000 } as const;

/** How many lines a change adds and removes, as its limit counts them, how many it may, and its largest files. */
export type Size = { readonly lines: number; readonly limit: number; readonly largest: readonly { readonly path: string; readonly lines: number }[] };

export function sizeOf(patch: Patch, reach: Reach): Size {
  const counted = patch.files.filter((file) => !isRecord(file) && (reach !== "ability" || !generated.test(file.path))).map((file) => ({ path: file.path, lines: file.added + file.removed }));
  return { lines: counted.reduce((sum, file) => sum + file.lines, 0), limit: maximumLines[reach], largest: counted.sort((left, right) => right.lines - left.lines).slice(0, 8) };
}

/** Node's modules that reach no network, process or secret. */
const allowedModules = "assert assert/strict buffer crypto events fs fs/promises os path stream string_decoder test timers timers/promises url util".split(" ").map((name) => `node:${name}`);

/** What a repair may import: the program's own files, these modules, and the packages for data and graphs. */
const allowedImport = new RegExp(`^(?:\\.\\.?/[\\w./-]+|${allowedModules.join("|")}|zod|@langchain/[\\w./-]+|better-sqlite3|@anthropic-ai/sdk)$`);

/** What an added line may not hold: ways to the checkout, the environment, other processes, the network, code made from text, or around the compiler. */
const forbiddenScript = /\bimport\.meta\b|\bprocess\s*(?:\?\.)?\s*\[|\bprocess\s*\??\.\s*(?:cwd|env|argv|binding|dlopen|exit|kill)\b|=\s*process\s*(?:[;,)]|$)|\/(?:host-runner|branch-git|pull-request-host)\.js\b|@ts-(?:ignore|nocheck|expect-error)|\beval\s*\(|\bFunction\s*\(|\bfetch\s*\(|\bWebSocket\b|\bglobalThis\b|\brequire\s*\(|\bcreateRequire\b/;

/** The same for C#. The new tests also show no window and send no input: they run while a person uses the machine. */
const forbiddenTool = /\bProcess\s*\.\s*Start\b|\b(?:Process)?StartInfo\b|\bnew\s+Process\b|\busing\s+static\b|\busing\s+\w+\s*=(?!.*\()|\b(?:ShellExecute|CreateProcess|WinExec)\w*|\bSystem\.(?:Net|Reflection|Runtime\.Loader|Diagnostics\.Process)\b|\bMicrosoft\.Win32\b(?!\.SafeHandles)|\bHttpClient\b|\bEnvironment\s*\.\s*(?!NewLine|TickCount|ProcessId|CurrentManagedThreadId)\w+|\bAssembly\s*\.\s*Load|\bActivator\b|\bModuleInitializer\b|\[\s*assembly\s*:|#pragma\b|\bSuppressMessage\b/;
const forbiddenToolTest = /\bVisible\s*=\s*true\b|\bShow(?:Dialog)?\s*\(|\bApplication\s*\.|\bMessageBox\b|\bSendKeys\b|\bSendInput\b|\bNativeMethods\b|\b(?:Dll|Library)Import\b|\bnew\s+(?:\w*Form|FormHost|KeyboardInput|PointerParker|WindowActivator)\b/;

/** Examples of what the three patterns above refuse, for the jobs that write a change; a test holds them against the patterns. */
export const refusedExamples = {
  script: ["import.meta", "process.env", "process.cwd", "process.argv", "process.exit", "process.kill", "process[", "eval(", "Function(", "fetch(", "WebSocket", "globalThis", "require(", "@ts-ignore", "@ts-expect-error", "@ts-nocheck", "host-runner.js", "branch-git.js", "pull-request-host.js"].map((text) => (text.endsWith(".js") ? `/${text}` : text)),
  tool: ["Process.Start", "StartInfo", "new Process", "ShellExecute", "using static", "using A = B;", "System.Net", "System.Reflection", "System.Runtime.Loader", "Microsoft.Win32", "HttpClient", "Environment.Exit", "Environment.GetEnvironmentVariable", "Assembly.Load", "Activator", "ModuleInitializer", "[assembly:", "#pragma", "SuppressMessage"],
  toolTest: ["Show(", "ShowDialog(", "Visible = true", "Application.", "MessageBox", "SendKeys", "SendInput", "NativeMethods", "DllImport", "LibraryImport", "new Form", "new FormHost", "new KeyboardInput", "new PointerParker", "new WindowActivator"],
} as const;

/** The rules for single lines, as a job is told them. `hasTools`: its change may hold C#. */
export const lineRules = (hasTools: boolean): string[] => [
  "- The program refuses an added line by its text, also in a comment or a string. In TypeScript these are refused, and what is like",
  `  them: ${refusedExamples.script.join("  ")}`,
  `  An import names a file of the program, zod, @langchain/..., better-sqlite3, @anthropic-ai/sdk or ${allowedModules.join(", ")}.`,
  ...(hasTools ? [
    `  In C#: ${refusedExamples.tool.join("  ")}`,
    `  In parity/tests/Parity.Tests/ also: ${refusedExamples.toolTest.join("  ")}`,
  ] : []),
];

const isTool = (path: string) => path.endsWith(".cs");

export function isNewTest(file: Patch["files"][number]): boolean {
  return file.change === "added" && (newTest.test(file.path) || newToolTest.test(file.path));
}

function brokenBy(file: Patch["files"][number], names: readonly string[], given: Reach): string | null {
  if (file.binary) return `${file.path} holds a NUL byte`;
  if (given !== "repair" && isRecord(file)) return file.change === "added" ? null : `${file.path}: only a new OpenSpec change may be written`;
  if (given === "ability") {
    const isHosted = file.change === "added" && newHostedTest.test(file.path);
    const isKnown = file.change === "modified" && (contract.test(file.path) || adjustableTest.test(file.path));
    if (isHosted || isKnown || (file.change !== "deleted" && generated.test(file.path))) return unpublishable(file.path, names) === null ? null : `${file.path} names this machine or its user`;
  }
  const reach = given === "ability" ? "proposal" : given;
  if (isNewTest(file) && (reach === "proposal" || !isTool(file.path))) return unpublishable(file.path, names) === null ? null : `${file.path} names this machine or its user`;
  if (file.path.startsWith("workflow/tests/")) return `${file.path}: a repair may add tests in new files workflow/tests/<name>.test.ts, with a name of a-z, 0-9 and -, and change or remove none`;
  if (reach === "proposal" && file.change === "added" && newToolFake.test(file.path)) return unpublishable(file.path, names) === null ? null : `${file.path} names this machine or its user`;
  if (reach === "proposal" && (proposable.test(file.path) || blockFiles.judging.includes(file.path)) && !readsChanges.includes(file.path)) return file.change === "deleted" ? `${file.path}: a proposal may not delete it` : unpublishable(file.path, names) === null ? null : `${file.path} names this machine or its user`;
  if (!repairableFiles.includes(file.path)) return `${file.path} is out of the loop's reach`;
  return file.change === "modified" ? null : `${file.path}: a repair may not add or delete it`;
}

/** The files of a change that it may not touch; the program puts them back, since a job cannot delete a file. */
export function outsideScope(patch: Patch, reach: Reach): string[] {
  return [...patch.others, ...patch.files.filter((file) => brokenBy(file, [], reach) !== null).map((file) => file.path)];
}

function brokenLine(path: string, line: string, names: readonly string[]): string | null {
  const text = line.trim();
  // In code `file:` names a value, and a backslash belongs to a pattern or an escape, unless a drive, a share or a link follows.
  const found = unpublishable(text.replace(/\bfile:(?!\/\/)/gi, "file ").replace(/\[[^\]\s]*\\\\[^\]\s]*\]/g, "[]").replace(/(["'`])\\\\\1/g, "''"), names);
  if (found !== null) return `an added line may not go into a public repository, ${found}: ${text}`;
  if (path.endsWith(".json") || isRecord({ path })) return null;
  if (isTool(path)) {
    const refused = forbiddenTool.test(text) || (path.startsWith("parity/tests/Parity.Tests/") && forbiddenToolTest.test(text));
    return refused ? `an added line uses what a proposal may not: ${text}` : null;
  }
  if (forbiddenScript.test(text)) return `an added line uses what a repair may not: ${text}`;
  const imported = [...text.matchAll(/(?:^(?:import|export|\})[^"'`]*?\bfrom\s*|^import\s*|\bimport\s*\(\s*)(["'`])(.*?)\1/g)].map((match) => match[2]!);
  if (/\bimport\s*\(\s*[^"'\s]/.test(text) || imported.some((name) => !allowedImport.test(name))) return `an added line imports what a repair may not: ${text}`;
  return null;
}

const sideOf = (layout: string, side: "before" | "after", path: string) => readFileSync(join(layout, side, path), "utf8");

/** How a revision checks less in its tests, its own new ones too, than the change it is made from. `layout` is as for `guardRepair`. */
export function weakenedSince(since: Patch, layout: string): string[] {
  const tests = since.files.filter((file) => file.change !== "added" && /^(?:workflow|parity)\/tests\/.+(?:\.test\.ts|Tests\.cs)$/.test(file.path));
  return tests.flatMap(({ path, change }) => (change === "deleted" ? [`${path}: a revision may not remove a test`] : weakenedTests(path, sideOf(layout, "before", path), sideOf(layout, "after", path))));
}

/** Every rule a repair's change breaks; empty when it may be reviewed. `names` are those of the machine and its user, `layout` is the folder `commitPatch` wrote its files to. */
export function guardRepair(patch: Patch, names: readonly string[], reach: Reach = "repair", layout: string | null = null): string[] {
  const broken = [...patch.others.map((path) => `${path} is no plain file`), ...patch.files.flatMap((file) => brokenBy(file, names, reach) ?? [])];
  const tests = patch.files.filter(isNewTest);
  if (tests.length === 0) broken.push("no new test file workflow/tests/<name>.test.ts shows the failure");
  if (patch.files.some((file) => file.path.startsWith("parity/src/")) && !tests.some((file) => isTool(file.path))) broken.push("a change of the parity tools has no new test file parity/tests/Parity.Tests/<Name>Tests.cs");
  const records = patch.files.filter(isRecord);
  if (tests.length === patch.files.length - records.length) broken.push("the change repairs nothing");
  if (new Set(records.map(({ path }) => recordFile.exec(path)![1])).size > 1) broken.push("it holds more than one OpenSpec change");
  const { lines, limit } = sizeOf(patch, reach);
  if (lines > limit) broken.push(`${lines} lines changed, more than ${limit}`);
  const texts = parsePatch(patch.text).filter((file) => !generated.test(file.path));
  if (reach === "ability") {
    for (const { path } of patch.files.filter((file) => file.change === "modified" && adjustableTest.test(file.path))) {
      broken.push(...(layout === null ? [`${path}: its cases could not be compared`] : weakenedTests(path, sideOf(layout, "before", path), sideOf(layout, "after", path))));
    }
  }
  for (const file of texts.filter(({ path }) => newHostedTest.test(path))) {
    // The loop runs the class its file names; tests of another would be left out unnoticed.
    const text = file.hunks.flatMap((hunk) => hunk.added).join("\n");
    const classes = [...text.matchAll(/\bclass\s+(\w+)/g)].map((match) => match[1]).filter((name) => name!.endsWith("Tests"));
    if (classes.join() !== basename(file.path, ".cs") || !/^namespace Parity\.Hosted\.Tests\b(?!\.)/m.test(text)) broken.push(`${file.path}: its one test class is ${basename(file.path, ".cs")} in the namespace Parity.Hosted.Tests`);
  }
  const added = texts.flatMap((file) => file.hunks.flatMap((hunk) => hunk.added.map((line) => [file.path, line] as const)));
  return [...broken, ...added.flatMap(([path, line]) => brokenLine(path, line, names) ?? [])];
}
