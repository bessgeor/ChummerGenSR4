// Decides what CI runs for a change.
//   node ci/plan.mjs --base <commit> [--head <commit>] | --all [--shards <n>] [--project <folder>]     prints one line of JSON
//
// With --project the project lies in a repository of its own: the commits are its, and only its jobs are planned. In a
// checkout of the harness without a project only the harness's jobs are.
//
// A workflow test file runs when a file it can reach changed. It reaches what its sources name with a relative path
// (imports, and files started as a child process) and the folders CHECKOUT_READS declares. Whatever cannot be placed
// runs everything. A wrong entry in the lists below can still hide a failure until the next full run: keep them true to
// what the tests read.
//
// The harness's jobs (typecheck, contracts, specs, tools, shards) run without the project's files, and the project's (app,
// lines, records, projectShards) with the harness beside it. A test file is the project's when it reads more of the project
// than the sample project holds.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readOwnership, sidesOf, trackedFiles } from "./ownership.mjs";

/** A change of one of these can affect every job. */
const everything = [
  /^\.github\//, /^ci\//, /^package(-lock)?\.json$/, /^workflow\/(package|tsconfig)\.json$/, /^\.gitattributes$/, /^\.gitignore$/,
  /^workflow\/harness-version\.json$/, // the harness the project's jobs fetch
];

/** Read by people and local tools only, unless a test reaches the file. */
const harmless = [/^[^/]+\.md$/, /^LICENSES\//, /^docs\//, /^\.agents\//, /^\.claude\//, /^\.run\//];

/** The paths each job other than the workflow tests reads. A path in none of the lists, nor harmless, runs everything. */
const areas = {
  typecheck: [/^workflow\/.*\.tsx?$/, /^workflow\/.*\/tsconfig\.json$/, /^contracts\/generated\/typescript\//],
  contracts: [/^contracts\//],
  specs: [/^openspec\//],
  tools: [/^parity\/(?!cases\/|discovery\/|fixtures\/|inventory\/)/, /^contracts\//, /^AGENTS\.md$/, /^workflow\/tests\/sample-project\//], // C# tests read the hash in AGENTS.md
  lines: [/^(Chummer|Core)\/.*\.cs$/, /^workflow\//, /^parity\/(src|tests|scripts)\//, /^contracts\//, /^openspec\//, /^docs\//, /^\.(agents|claude|run)\//, /^AGENTS\.md$/],
  app: [/^Chummer\//, /^Core\//, /^tests\//, /^parity\//, /^bin\//, /^contracts\//, /^workflow\/goals\//, /^ChummerGenSR4\.sln$/, /^workflow\/adapter\.json$/], // the build is held to the met goals
  records: [/^openspec\//, /^fixes\//],
};

/** The areas whose jobs are the project's. The lines are looked for on both sides, since a change of either can bring one. */
const projectAreas = ["app", "records"];

/** Everything the interaction inventory of the checked-out app is built from. */
const appSource = ["Chummer/", "Core/", "bin/lang/", "parity/cases/", "parity/inventory/"];

/**
 * What the files that locate the checkout (`import.meta`, `process.cwd()`, in a test also `projectRoot`) read there besides
 * the paths they name. A file that locates it and is missing here is taken to read everything.
 */
export const CHECKOUT_READS = {
  "workflow/src/harness-root.ts": ["workflow/adapter.json"], // adapter.ts finds the file through it; other readers name theirs
  "workflow/src/harness-settings.ts": [], // names workflow/harness.yaml itself
  "workflow/src/self/self-scope.ts": [], // only names both among what a change may not hold
  "workflow/src/engine/gsd-path.ts": [], // names the file it starts
  "workflow/src/engine/proof-command.ts": [], // its folder is the worktree that GSD Path checks
  "workflow/src/engine/proofs.ts": [], // names the file it starts
  "workflow/src/engine/task-command.ts": [], // its folder is the task that GSD Path started it in
  "workflow/src/engine/task-desk.ts": [], // names the file it starts
  "workflow/src/engine/wave-review.ts": [], // names the file it starts
  "workflow/src/dashboard/bundle.ts": ["workflow/src/dashboard/client/"],
  "workflow/tests/app-inventory.test.ts": appSource,
  "workflow/tests/app-names.test.ts": ["workflow/src/", "parity/src/"],
  "workflow/tests/case-plan.test.ts": [],
  "workflow/tests/checkpoint-database.test.ts": [],
  "workflow/tests/committed-cases.test.ts": ["parity/cases/", "parity/discovery/", "parity/fixtures/characters/"],
  "workflow/tests/committed-tuning.test.ts": ["workflow/evals/"],
  "workflow/tests/count-trial.test.ts": ["workflow/adapter.json"], // starts the script it measures with
  "workflow/tests/dashboard.test.ts": [],
  "workflow/tests/diagnosis-fixtures.ts": ["contracts/examples/"],
  "workflow/tests/diagnosis-harness.ts": ["contracts/examples/", "fixes/"],
  "workflow/tests/discovery-attempts.test.ts": [],
  "workflow/tests/discovery-plan-actions.test.ts": ["contracts/schemas/"],
  "workflow/tests/fix-changes.test.ts": ["fixes/"],
  "workflow/tests/guarded-goals.test.ts": [], // starts the command it names
  "workflow/tests/host.test.ts": [],
  "workflow/tests/inventory-command.test.ts": appSource,
  "workflow/tests/fix-evidence.test.ts": ["contracts/examples/"],
  "workflow/tests/inventory-fixtures.ts": ["contracts/examples/"],
  "workflow/tests/lane-agent.test.ts": [],
  "workflow/tests/lock-holder.ts": [],
  "workflow/tests/loop-dashboard.test.ts": [],
  "workflow/tests/project-characters.test.ts": ["parity/fixtures/characters/", "parity/fixtures/settings/"],
  "workflow/tests/project-goals.test.ts": [
    ...appSource, "workflow/goals/",
    "workflow/src/cases/", "workflow/src/coverage/", "parity/src/", "contracts/schemas/", // the coverage goal's rule names files there
  ],
  "workflow/tests/project-root.test.ts": [],
  "workflow/tests/repair-fixtures.ts": ["contracts/examples/"],
  "workflow/tests/source-ways.test.ts": [...appSource, "parity/discovery/", "parity/fixtures/characters/", "workflow/goals/"],
  "workflow/tests/triage.test.ts": ["contracts/examples/"],
  "workflow/tests/widening-fixtures.ts": ["contracts/examples/"],
};

/**
 * Tests that only look through the text of the folders they declare. A change there runs them, but it does not make a file
 * tested: one that no other test reaches still runs everything.
 */
const SCANS = new Set(["workflow/tests/app-names.test.ts"]);

/** Seconds of the slow test files on a hosted machine, to spread them evenly; any other file counts as `otherSeconds`. */
const slowSeconds = {
  "loop-graph": 204, "tuning-worktree": 175, "git-integration": 168, "widening-graph": 152, "repair-service": 138, "tuning-graph": 99,
  "repair-planned": 95, "widening-branch": 82, "repair-tries": 82, "fix-promotion": 66, "goal-graph": 64, "diagnosis-graph": 64, "discovery-graph": 41,
  "widening-tries": 37, "repair-graph": 36, "tuning-cycle": 36, "eval-yield": 33, "tuning-holdout": 29, "eval-run": 26,
  "discovery-attempts": 23, "inventory-command": 21, "eval-dataset": 21, "diagnosis-hypotheses": 21, "tuning-propose": 17,
};
const otherSeconds = 5;
const secondsPerShard = 400;

const git = (root, ...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 27 }).split("\0").filter((line) => line !== "");

const matches = (patterns, file) => patterns.some((pattern) => pattern.test(file));

/** The tracked files of both sides, with the ID of each one's content; the project's may lie in a checkout of its own. */
export function readCheckout(root, project = root) {
  const placed = trackedFiles(root, project);
  const blobs = new Map([...placed].map(([file, { blob }]) => [file, blob]));
  const texts = new Map();
  const read = (file) => {
    if (!texts.has(file)) {
      const path = join(placed.get(file)?.root ?? root, file);
      texts.set(file, existsSync(path) ? readFileSync(path, "utf8") : "");
    }
    return texts.get(file);
  };
  return { files: new Set(blobs.keys()), blobs, read };
}

export const testFiles = (files) => [...files].filter((file) => /^workflow\/tests\/.*\.test\.ts$/.test(file)).sort();

function resolveNamed(from, name, files) {
  const path = posix.normalize(posix.join(posix.dirname(from), name));
  return [path, path.replace(/\.js$/, ".ts"), `${path}.ts`, `${path}/index.ts`].find((candidate) => files.has(candidate));
}

/** The files a test file reaches through its sources, and the folders ("" is the whole checkout) read besides them. */
export function reach(test, files, read) {
  const reached = new Set();
  const folders = new Set();
  const queue = [test];
  while (queue.length > 0) {
    const file = queue.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    if (!/\.(ts|mjs|js)$/.test(file)) continue;
    const text = read(file);
    for (const [, , name] of text.matchAll(/(["'`])(\.\.?\/[^"'`\n]*)\1/g)) {
      const named = resolveNamed(file, name, files);
      if (named !== undefined) queue.push(named);
    }
    const locates = /\bimport\.meta\b|\bprocess\.cwd\(\)/.test(text) || (file.startsWith("workflow/tests/") && /\bprojectRoot\b/.test(text));
    if (locates) for (const folder of CHECKOUT_READS[file] ?? [""]) folders.add(folder);
  }
  return { files: reached, folders: [...folders] };
}

/** A project for the tests that need one but not Chummer; the same files at the same paths (ci/test/sample-project.test.mjs). */
export const sampleProject = "workflow/tests/sample-project/";

/** Whether a test that reaches this reads more of the project than the sample holds, so that it is one of the project's. */
export function needsProject(reached, files, ownership) {
  const isSampled = (path) => [...files].some((file) => file.startsWith(sampleProject + path));
  return [...reached.files, ...reached.folders].some((path) => path === "" || (sidesOf(path, ownership).includes("project") && !isSampled(path)));
}

const reaches = (reached, file) => reached.files.has(file) || reached.folders.some((folder) => file.startsWith(folder));

/** Changes when anything a test file reaches changes; its stored coverage counts only for the same key. */
export function inputKey(test, checkout) {
  const reached = reach(test, checkout.files, checkout.read);
  const hash = createHash("sha256");
  for (const file of [...checkout.files].filter((candidate) => reaches(reached, candidate)).sort()) hash.update(`${file}\0${checkout.blobs.get(file)}\0`);
  return hash.digest("hex").slice(0, 24);
}

/** Spreads test files over at most `most` machines, the slowest first, each to the machine with the least to do. */
export function shards(tests, most) {
  const seconds = (test) => slowSeconds[posix.basename(test, ".test.ts")] ?? otherSeconds;
  const total = tests.reduce((sum, test) => sum + seconds(test), 0);
  const machines = Array.from({ length: Math.min(most, Math.ceil(total / secondsPerShard)) }, (_, index) => ({ name: String(index + 1), seconds: 0, tests: [] }));
  for (const test of [...tests].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b))) {
    const machine = machines.reduce((least, next) => (next.seconds < least.seconds ? next : least));
    machine.tests.push(test);
    machine.seconds += seconds(test);
  }
  return machines.map(({ name, tests: files }) => ({ name, tests: files }));
}

/** `changed` is null to run everything; `side` leaves out the other side's jobs. */
export function plan({ files: tracked, read, changed, maxShards = 4, ownership = readOwnership(), side = null }) {
  const files = new Set([...tracked, ...(changed ?? [])]);
  const tests = testFiles(tracked);
  const reached = new Map(tests.map((test) => [test, reach(test, files, read)]));
  const isReached = (file) => tests.some((test) => (SCANS.has(test) ? reached.get(test).files.has(file) : reaches(reached.get(test), file)));
  const isPlaced = (file) => Object.values(areas).some((patterns) => matches(patterns, file)) || file.startsWith("workflow/") || matches(harmless, file);
  const cause = changed === null ? "a full run" : changed.find((file) => matches(everything, file) || !isPlaced(file));
  const unreached = changed?.find((file) => file.startsWith("workflow/") && !file.endsWith(".md") && !isReached(file));
  const why = {};
  for (const test of tests) {
    const hit = changed?.find((file) => reaches(reached.get(test), file));
    if (cause !== undefined) why[test] = `everything runs: ${cause}`;
    else if (unreached !== undefined) why[test] = `no test reaches ${unreached}`;
    else if (hit !== undefined) why[test] = `reaches ${hit}`;
  }
  const isProjects = (test) => needsProject(reached.get(test), files, ownership);
  const isLeftOut = (area) => side !== null && area !== "lines" && projectAreas.includes(area) !== (side === "project");
  const runs = (area) => !isLeftOut(area) && (cause !== undefined || changed.some((file) => matches(areas[area], file)));
  return {
    ...Object.fromEntries(Object.keys(areas).map((area) => [area, runs(area)])),
    shards: shards(side === "project" ? [] : Object.keys(why).filter((test) => !isProjects(test)), maxShards),
    projectShards: shards(side === "harness" ? [] : Object.keys(why).filter(isProjects), maxShards),
    testsPicked: Object.keys(why).length, testsTotal: tests.length, why,
  };
}

export const changedFiles = (root, base, head) => git(root, "diff", "--name-only", "--no-renames", "-z", `${base}...${head}`);

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, "..");
  const option = (name) => {
    const index = process.argv.indexOf(`--${name}`);
    return index < 0 ? undefined : process.argv[index + 1];
  };
  const base = option("base");
  const maxShards = Number(option("shards") ?? 4);
  if ((base === undefined) !== process.argv.includes("--all") || !Number.isInteger(maxShards) || maxShards < 1) {
    console.error("usage: node ci/plan.mjs --base <commit> [--head <commit>] | --all [--shards <n>] [--project <folder>]");
    process.exit(2);
  }
  const project = resolve(option("project") ?? root);
  const checkout = readCheckout(root, project);
  const changed = base === undefined ? null : changedFiles(project, base, option("head") ?? "HEAD");
  const side = project !== root ? "project" : checkout.files.has("workflow/adapter.json") ? null : "harness";
  console.log(JSON.stringify(plan({ ...checkout, changed, maxShards, side })));
}
