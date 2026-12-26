// Prototype, not part of the harness: tests the goal reviewer on accepted changes and on copies broken on purpose.
// node --import tsx <this file> <repo> <work folder> mutants|review   (cwd: the repo; writes only to the work folder)
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const [repo, work, mode] = process.argv.slice(2) as [string, string, string];
const kit = import.meta.dirname, out = join(work, "out");
mkdirSync(out, { recursive: true });
const load = (path: string) => import(pathToFileURL(join(repo, "workflow", "src", path)).href);
const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 1e9 });
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
type Step = { id: string; start: string; tip: string; goal: any; before: any; after: any; plan: any };
type Broken = { step: string; file: string; line: number; op: string; before: string; after: string; changed: string; verdict: string; failed: string[] };
const steps: Step[] = [...json(join(kit, "steps.json")), ...(existsSync(join(work, "real.json")) ? json(join(work, "real.json")) : [])];

function exportTree(commit: string, folder: string, paths: string[]): void {
  rmSync(folder, { recursive: true, force: true }); mkdirSync(folder, { recursive: true });
  git("archive", "--format=tar", "-o", `${folder}.tar`, commit, ...paths);
  execFileSync("tar", ["-xf", `${folder}.tar`.split(/[\\/]/).at(-1)!, "-C", folder.split(/[\\/]/).at(-1)!], { cwd: join(folder, "..") });
  rmSync(`${folder}.tar`);
}
function breakLine(file: string, line: number, changed: string): void {
  const lines = readFileSync(file, "utf8").split("\n");
  lines[line - 1] = changed; writeFileSync(file, lines.join("\n"));
}
type Op = { name: string; apply: (line: string) => string | null };
const swap = (name: string, from: RegExp, to: string): Op => ({ name, apply: (l) => (from.test(l) ? l.replace(from, to) : null) });
const ops: Op[] = [
  swap("== to !=", / == /, " != "), swap("!= to ==", / != /, " == "), swap("&& to ||", / && /, " || "), swap("|| to &&", / \|\| /, " && "),
  swap("< to <=", / < /, " <= "), swap("++ to --", /\+\+/, "--"), swap("true to false", /\btrue\b/, "false"), swap("false to true", /\bfalse\b/, "true"),
  { name: "drop the statement", apply: (l) => (/^\s*[\w.]+(\(.*\)|(\+\+)|\s*=\s*.*);\s*$/.test(l) && !/\bnew \w/.test(l) ? l.replace(/\S.*;/, ";") : null) },
  { name: "drop the last argument", apply: (l) => { const m = /, [\w.]+\)(?=[,;)])/.exec(l); return m ? l.replace(m[0], ")") : null; } },
];
const pathOfTests = join(work, "check");

function mutants(step: Step, sample: number): Broken[] {
  exportTree(step.tip, pathOfTests, ["Core", "parity/tests/Parity.Tests"]);
  cpSync(join(kit, "tests"), join(work, "tests"), { recursive: true });
  const env = { ...process.env, DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" };
  const project = join(work, "tests", "T.csproj"), program = join(work, "tests", "bin", "Debug", "net10.0", "T.dll");
  const test = (...more: string[]) => {
    const build = spawnSync("dotnet", ["build", project, "-v", "quiet", ...more], { env, encoding: "utf8" });
    if (build.status !== 0) return { verdict: "does not build", failed: [] as string[], text: build.stdout };
    const run = spawnSync("dotnet", [program, "-noColor"], { encoding: "utf8", env });
    const failed = [...run.stdout.matchAll(/^\s+(\S.*) \[FAIL\]/gm)].map((m) => m[1]!.split(".").at(-1)!);
    return { verdict: failed.length > 0 ? "confirmed" : run.status === 0 ? "no test notices" : `run ${run.status}`, failed, text: run.stdout };
  };
  const base = test();
  console.log(`${step.id}: unbroken: ${base.verdict}`);
  if (base.verdict !== "no test notices") throw new Error(`The unbroken change must pass: ${base.text.slice(-3000)}`);
  const all: Omit<Broken, "verdict" | "failed">[] = [];
  for (const file of git("diff", "--name-only", step.start, step.tip, "--", "Core/*.cs").trim().split("\n").filter(Boolean)) {
    if (spawnSync("git", ["-C", repo, "cat-file", "-e", `${step.tip}:${file}`]).status !== 0) continue;
    const lines = git("show", `${step.tip}:${file}`).split("\n");
    let n = 0;
    for (const l of git("diff", "-U0", step.start, step.tip, "--", file).split("\n")) {
      const h = /^@@ .*\+(\d+)/.exec(l);
      if (h) { n = Number(h[1]); continue; }
      if (n === 0 || !l.startsWith("+")) continue;
      const line = lines[n - 1]!; const at = n++;
      if (/^\s*(\/\/|using )/.test(line)) continue;
      for (const op of ops) { const changed = op.apply(line); if (changed !== null && changed !== line) all.push({ step: step.id, file, line: at, op: op.name, before: line.trim(), after: changed.trim(), changed }); }
    }
  }
  // An even, repeatable sample over the change.
  const chosen = all.length <= sample ? all : Array.from({ length: sample }, (_, i) => all[Math.floor(((i + 0.5) * all.length) / sample)]!);
  console.log(`${step.id}: ${all.length} possible breakages, ${chosen.length} tried`);
  return chosen.map((item) => {
    const path = join(pathOfTests, item.file), before = readFileSync(path);
    breakLine(path, item.line, item.changed);
    const { verdict, failed } = test("--no-restore");
    writeFileSync(path, before);
    console.log(`${item.file}:${item.line} ${item.op}: ${verdict} ${failed.length}`);
    return { ...item, verdict, failed };
  });
}

async function review(): Promise<void> {
  const { goalReviewPrompt } = await load("goal/goal-prompts.ts");
  const { ReviewOutputSchema, validateReview } = await load("repair/review.ts");
  const { ClaudeAdapter } = await load("agents/claude-adapter.ts");
  const broken: Broken[] = [...json(join(kit, "broken.json")), ...(existsSync(join(out, "mutants.json")) ? json(join(out, "mutants.json")) : [])];
  type Sample = { key: string; step: Step; broken: Broken | null };
  const samples: Sample[] = steps.flatMap((step) => [
    ...[1, 2].map((n) => ({ key: `${step.id}-accepted-${n}`, step, broken: null })),
    ...broken.filter((b) => b.step === step.id && b.verdict === "confirmed").slice(0, 5).map((b, i) => ({ key: `${step.id}-broken-${i + 1}`, step, broken: b })),
  ]);
  const runner = new ClaudeAdapter(process.env["PROTO_CLAUDE"] ?? "claude", process.env);
  const one = async ({ key, step, broken }: Sample) => {
    const file = join(out, `${key}.json`);
    if (existsSync(file)) return;
    const folder = join(work, "jobs", key), source = join(folder, "source"), context = join(folder, "context"), base = join(folder, "base");
    mkdirSync(folder, { recursive: true });
    exportTree(step.tip, source, ["Core", "Chummer", "parity/tests"]);
    if (broken !== null) breakLine(join(source, broken.file), broken.line, broken.changed);
    exportTree(step.start, base, ["Core", "Chummer", "parity/tests"]);
    // The diff of the two folders, with the names git would show.
    const diff = (spawnSync("git", ["diff", "--no-index", "--no-prefix", "base", "source"], { cwd: folder, encoding: "utf8", maxBuffer: 1e9 }).stdout as string)
      .replace(/^diff --git (?:base|source)\/(\S.*?) (?:base|source)\//gm, "diff --git a/$1 b/").replace(/^--- base\//gm, "--- a/").replace(/^\+\+\+ source\//gm, "+++ b/");
    rmSync(base, { recursive: true, force: true });
    mkdirSync(context, { recursive: true }); writeFileSync(join(context, "change.diff"), diff);
    const goalStep = { plan: step.plan, reviews: [], reply: null, style: null, after: step.after };
    const prompt = goalReviewPrompt({ goal: step.goal, before: step.before, step: goalStep, diff }, { source, context });
    writeFileSync(join(folder, "prompt.txt"), prompt);
    if (process.env["PROTO_DRY"] !== undefined) { console.log(`${key}: prompt ${prompt.length}, diff ${diff.length}`); return; }
    const result = await runner.run({ kind: "goal-review", label: key, prompt, images: [], schema: ReviewOutputSchema, validate: validateReview,
      workspace: { folder: context, readOnly: [source] }, choice: { provider: "claude", model: "claude-opus-5-6", effort: "high", timeoutMinutes: 45 }, logFile: join(folder, "log.jsonl") });
    if (!result.ok) { console.log(`${key}: ${result.failure.kind}: ${result.failure.message.slice(0, 300)}`); return; }
    const { verdict, findings, summary } = result.output;
    writeFileSync(file, JSON.stringify({ key, broken, verdict, findings, summary, durationMs: result.durationMs, usage: result.usage }, null, 1));
    console.log(`${key}: ${verdict}, ${findings.length} findings, ${(result.durationMs / 60000).toFixed(1)} min`);
    rmSync(source, { recursive: true, force: true });
  };
  const queue = [...samples];
  await Promise.all([1, 2].map(async () => { for (let next = queue.shift(); next !== undefined; next = queue.shift()) await one(next); }));
}
if (mode === "mutants") {
  const real = steps.filter((step) => step.id.startsWith("real"));
  writeFileSync(join(out, "mutants.json"), JSON.stringify(real.flatMap((step) => mutants(step, 16)), null, 1));
} else await review();
