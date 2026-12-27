// Prototype, not part of the harness: the goal reviewer and Claude's /code-review on the same sound and broken changes.
// node --import tsx <this file> <repo> <work folder>   (cwd: the repo; writes only to the work folder)
// PROTO_CLAUDE: the claude to use. PROTO_DRY: prepare one copy per step and start no model. PROTO_ONLY: ids, comma separated.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [repo, work] = process.argv.slice(2) as [string, string];
const out = join(work, "out"), jobs = join(work, "jobs");
for (const folder of [out, jobs]) mkdirSync(folder, { recursive: true });
const load = (path: string) => import(pathToFileURL(join(repo, "workflow", "src", path)).href);
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
type Step = { id: string; start: string; tip: string; goal: any; before: any; after: any; plan: any };
type Case = { id: string; step: string; kind: string; file: string | null; old: string | null; new: string | null };
const steps = new Map<string, Step>(json(join(import.meta.dirname, "steps.json")).map((s: Step) => [s.id, s]));
const only = process.env["PROTO_ONLY"]?.split(",");
const cases: Case[] = json(join(import.meta.dirname, "cases.json")).filter((c: Case) => only === undefined || only.includes(c.id));
const claude = process.env["PROTO_CLAUDE"] ?? "claude", model = "claude-opus-5-6";
const { goalReviewPrompt } = await load("goal/goal-prompts.ts");
const { ReviewOutputSchema, validateReview } = await load("repair/review.ts");
const { ClaudeAdapter, billingVariables } = await load("agents/claude-adapter.ts");

const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "user.name=Author", "-c", "user.email=author@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8", maxBuffer: 1e9 });
function put(commit: string, folder: string): void {
  for (const old of ["Core", "Chummer", "parity"]) rmSync(join(folder, old), { recursive: true, force: true });
  git(repo, "archive", "--format=tar", "-o", join(folder, "..", "tree.tar"), commit, "Core", "Chummer", "parity/tests");
  execFileSync("tar", ["-xf", "../tree.tar"], { cwd: folder }); rmSync(join(folder, "..", "tree.tar"));
}
/** A repository of two commits, before and after the change, under a name that tells nothing. */
function prepare(item: Case, step: Step, folder: string): string {
  rmSync(folder, { recursive: true, force: true });
  const source = join(folder, "source"); mkdirSync(source, { recursive: true });
  git(source, "init", "-q", "-b", "main");
  put(step.start, source); git(source, "add", "-A", "-f"); git(source, "commit", "-q", "-m", "Before the change");
  put(step.tip, source);
  if (item.file !== null) {
    const path = join(source, item.file), text = readFileSync(path, "utf8"), ends = (s: string) => (text.includes("\r\n") ? s.replaceAll("\n", "\r\n") : s);
    if (!text.includes(ends(item.old!))) throw new Error(`${item.id}: the text to change is not there`);
    writeFileSync(path, text.replace(ends(item.old!), () => ends(item.new!)));
  }
  git(source, "add", "-A", "-f");
  const { plan, goal } = step;
  git(source, "commit", "-q", "-m", [plan.title, "", plan.reason, "", ...plan.instructions.map((i: string) => `- ${i}`), "", `Goal: ${goal.title}`, ...goal.objective.map((o: string) => `- ${o}`)].join("\n"));
  return source;
}
async function ours(step: Step, folder: string, source: string): Promise<object> {
  const diff = git(source, "diff", "HEAD~1", "HEAD"), context = join(folder, "context");
  mkdirSync(context); writeFileSync(join(context, "change.diff"), diff);
  const prompt = goalReviewPrompt({ goal: step.goal, before: step.before, step: { plan: step.plan, reviews: [], reply: null, style: null, after: step.after }, diff }, { source, context });
  if (process.env["PROTO_DRY"] !== undefined) return { prompt: prompt.length, diff: diff.length };
  const result = await new ClaudeAdapter(claude, process.env).run({ kind: "goal-review", label: "review", prompt, images: [], schema: ReviewOutputSchema, validate: validateReview,
    workspace: { folder: context, readOnly: [source] }, choice: { provider: "claude", model, effort: "high", timeoutMinutes: 45 }, logFile: join(folder, "log.jsonl") });
  if (!result.ok) throw new Error(`${result.failure.kind}: ${result.failure.message.slice(0, 300)}`);
  return { ...result.output, durationMs: result.durationMs, usage: result.usage };
}
function skill(source: string): Promise<object> {
  const args = ["-p", "/code-review medium HEAD~1..HEAD", "--model", model, "--output-format", "json", "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "",
    "--permission-mode", "dontAsk", "--allowedTools", "Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git status:*),Bash(git rev-parse:*),Bash(git grep:*),Bash(git blame:*),Read,Grep,Glob,Agent,Task,Skill"];
  if (process.env["PROTO_DRY"] !== undefined) return Promise.resolve({ args });
  const env = { ...process.env }; for (const name of billingVariables) delete env[name];
  return new Promise((resolve, reject) => {
    const started = Date.now(), child = spawn(claude, args, { cwd: source, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let text = "", error = ""; child.stdout.on("data", (d) => (text += d)); child.stderr.on("data", (d) => (error += d));
    const timer = setTimeout(() => child.kill(), 45 * 60_000);
    child.on("error", reject);
    child.on("close", (status) => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(text);
        if (status !== 0 || result.is_error) throw new Error(String(result.result));
        resolve({ text: result.result, durationMs: Date.now() - started, usage: result.usage, costUsd: result.total_cost_usd, turns: result.num_turns, denials: result.permission_denials });
      } catch (e) { reject(new Error(`status ${status}: ${(e as Error).message.slice(0, 300)} ${error.slice(0, 300)}`)); }
    });
  });
}
type Job = { item: Case; arm: "ours" | "skill"; n: number };
const all: Job[] = cases.flatMap((item) => (["ours", "skill"] as const).flatMap((arm) => (item.kind === "sound" ? [1, 2] : [1]).map((n) => ({ item, arm, n }))));
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);
const queue = (process.env["PROTO_DRY"] !== undefined ? all.filter((j) => j.n === 1) : all).sort((a, b) => hash(a.item.id + a.arm + a.n).localeCompare(hash(b.item.id + b.arm + b.n)));
let failures = 0;
await Promise.all([1, 2, 3].map(async (lane) => {
  for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
    const { item, arm, n } = job, key = `${item.id}-${arm}-${n}`, file = join(out, `${key}.json`);
    if (existsSync(file) || failures >= 4) continue;
    const step = steps.get(item.step)!, folder = join(jobs, hash(key)), started = Date.now();
    mkdirSync(join(jobs, hash(key)), { recursive: true });
    try {
      const source = prepare(item, step, folder);
      const result = arm === "ours" ? await ours(step, folder, source) : await skill(source);
      const changed = spawnSync("git", ["status", "--porcelain"], { cwd: source, encoding: "utf8" }).stdout;
      writeFileSync(`${file}.tmp`, JSON.stringify({ key, id: item.id, kind: item.kind, arm, n, changed, ...result }, null, 1)); renameSync(`${file}.tmp`, file);
      console.log(`lane ${lane}: ${key}: done in ${((Date.now() - started) / 60000).toFixed(1)} min`);
      rmSync(folder, { recursive: true, force: true });
    } catch (error) { failures++; console.log(`lane ${lane}: ${key}: FAILED ${(error as Error).message}`); }
  }
}));
console.log(failures >= 4 ? "Stopped after 4 failures." : "All done.");
