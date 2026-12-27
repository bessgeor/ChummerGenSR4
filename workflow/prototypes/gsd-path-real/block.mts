/**
 * Prototype, not for merging: the harness's develop and review rounds as the command GSD Path
 * starts for each task, with real `claude -p` jobs on the subscription. A round that ended is
 * saved, so that a stopped or paused task goes on from it.
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { developRound, newWork, reviewRound, sendBack } from "./rounds/develop-review.ts";

const env = process.env;
const brief = readFileSync(0, "utf8");
const id = /coder for GSD Path task (\w+)/.exec(brief)![1]!;
const taskPath = /^Task file: (.*?)\r?$/m.exec(brief)![1]!;
const task = readFileSync(taskPath, "utf8").replaceAll("\r\n", "\n");
const isolate = process.cwd();
const section = (name: string) => task.split(`## ${name}\n`)[1]!.split("\n## ")[0]!.trim();
const files = [.../^files:\n((?:  - .*\n)+)/m.exec(task)![1]!.matchAll(/- (\S+)/g)].map((m) => m[1]!);
const testFile = `test/${files[0]!.split("/").pop()}`;
const log = (event: string, more: object = {}) =>
  appendFileSync(env["KIT_LOG"]!, `${JSON.stringify({ at: Date.now() / 1000, id, event, ...more })}\n`);
const git = (folder: string, ...args: string[]) => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" });

// The jobs run with the person's own home, where the Claude CLI is signed in, and without API keys.
const removed = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY", "GSD_PATH_JEV"];
const jobEnv: Record<string, string> = { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" };
for (const [name, value] of Object.entries(env)) if (value !== undefined && !removed.includes(name.toUpperCase())) jobEnv[name] = value;
for (const name of ["HOME", "USERPROFILE"]) {
  delete jobEnv[name];
  if (env[`KIT_${name}`]) jobEnv[name] = env[`KIT_${name}`]!;
}

const text = { type: "string" };
const developSchema = { type: "object", additionalProperties: false, required: ["made", "reason", "summary"], properties: { made: { type: "boolean" }, reason: text, summary: text } };
const reviewSchema = { type: "object", additionalProperties: false, required: ["verdict", "findings"], properties: { verdict: { enum: ["approve", "revise"] }, findings: { type: "array", items: text } } };

type Job = { ok: true; answer: any } | { ok: false; reason: string };
function claude(kind: string, folder: string, prompt: string, model: string, schema: object, writable: boolean): Promise<Job> {
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--json-schema", JSON.stringify(schema), "--effort", "medium", "--model", model,
    "--permission-mode", writable ? "acceptEdits" : "dontAsk", "--tools", writable ? "Read,Grep,Glob,Edit,Write" : "Read,Grep,Glob",
    "--strict-mcp-config", "--no-session-persistence", "--setting-sources", ""];
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(env["KIT_CLAUDE"]!, [...JSON.parse(env["KIT_CLAUDE_ARGS"] ?? "[]"), ...args], { cwd: folder, env: jobEnv, windowsHide: true });
    let out = "", err = "", guard = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      out += chunk;
      const key = /"apiKeySource":"([^"]*)"/.exec(out)?.[1];
      if (key !== undefined && key !== "none" && guard === "") { guard = `would bill an API key (${key})`; child.kill(); }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk));
    const timer = setTimeout(() => { guard = "took longer than 8 minutes"; child.kill(); }, 8 * 60_000);
    child.on("error", (error) => (err += error.message));
    child.on("close", (code) => {
      clearTimeout(timer);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('{"type":"result"') || (l.startsWith("{") && JSON.parse(l).type === "result"));
      const result = line === undefined ? null : JSON.parse(line);
      const answer = result?.structured_output;
      const ok = guard === "" && result?.is_error !== true && answer !== undefined;
      const reason = guard || `exit ${code}: ${result?.result ?? err}`.slice(0, 600);
      log(`${kind}-job`, { ok, seconds: (Date.now() - started) / 1000, cost: result?.total_cost_usd, ...(ok ? {} : { reason }) });
      done(ok ? { ok, answer } : { ok: false, reason });
    });
    child.stdin.on("error", () => undefined).end(prompt);
  });
}

// The rounds that ended before a stop: the work so far and the change as a patch on the same base.
const saved = join(env["KIT_STATE"]!, id);
mkdirSync(saved, { recursive: true });
const base = git(isolate, "rev-parse", "HEAD").trim();
const parent = mkdtempSync(join(tmpdir(), "gp-")), own = join(parent, "w");
git(isolate, "worktree", "add", "-q", "--detach", own, base);
const change = () => { git(own, "add", "-A"); return execFileSync("git", ["-C", own, "diff", "--cached", "--binary", base]); };
const stateFile = join(saved, "state.json"), patchFile = join(saved, "change.patch");
let next: any = { to: "develop", work: newWork };
if (existsSync(stateFile)) {
  const before = JSON.parse(readFileSync(stateFile, "utf8"));
  // A task that ran again starts from a newer base; the patch is applied there, or the task starts over.
  const applied = spawnSync("git", ["-C", own, "apply", "--index", "--whitespace=nowarn", patchFile]);
  if (applied.status === 0) next = before.next;
  log("resumed", { applied: applied.status === 0, sameBase: before.base === base, at_step: next.to, rounds: next.work.rounds });
}
const save = () => { writeFileSync(patchFile, change()); writeFileSync(stateFile, JSON.stringify({ base, next })); log("saved", { due: next.to, rounds: next.work.rounds }); };

const job = `${section("Context")}\n\nWhat must hold:\n${section("Acceptance criteria")}\n\nChange only ${files.join(", ")}. The test ${testFile} is given and must not be changed.`;
const bench: any = {
  develop: async (work: any) => {
    const before = change().toString();
    const feedback = work.feedback === null ? "" : `\n\nYour change is in the folder already. It was sent back:\n${work.feedback.text}`;
    const result = await claude("develop", own, `You are the developer of a small JavaScript library.\n\n${job}${feedback}\n\nYou cannot run commands. Answer with made (false only if it cannot be done), reason and a one-line summary.`, "claude-sonnet-5-6", developSchema, true);
    if (!result.ok) return { kind: "failed", work, reason: result.reason };
    const after = change().toString();
    return { kind: "answered", work, answer: { ...result.answer, moved: after !== before, changed: after !== "" } };
  },
  review: async (work: any) => {
    const result = await claude("review", own, `You review a change to a small JavaScript library before it is merged. Its tests pass already. Ask for changes only when something is wrong.\n\nThe task was:\n${job}\n\nThe change:\n${change().toString()}\n\nAnswer with verdict and findings.`, "claude-opus-5-6", reviewSchema, false);
    return result.ok ? { kind: "answered", work, answer: result.answer } : { kind: "failed", work, reason: result.reason };
  },
};
const rules = { rounds: 3, refusals: 2, afterLastRefusal: "give-up", failedReview: "give-up", failedRound: "give-up", declinedRevision: "pass" } as const;

log("start");
let paused = false;
while (["develop", "check", "review"].includes(next.to)) {
  if (next.to === "develop") next = await developRound(bench, rules, next.work);
  else if (next.to === "check") {
    const strayed = git(own, "diff", "--cached", "--name-only", base).split("\n").filter((f) => f !== "" && !files.includes(f));
    const run = spawnSync(process.execPath, ["--test", testFile], { cwd: own, encoding: "utf8" });
    const ok = run.status === 0 && strayed.length === 0;
    log("check", { ok });
    const said = strayed.length > 0 ? `These files are not yours to change: ${strayed.join(", ")}` : run.stdout.slice(-3000);
    next = ok ? { to: "review", work: { ...next.work, unchecked: false } } : sendBack(next.work, { source: "check", text: said, folders: [] }, rules);
  } else next = await reviewRound(bench, rules, next.work);
  save();
  // As if the subscription's limit came here: the task asks to wait, and is started again after the answer.
  if (env["KIT_LIMIT"] === id && next.to === "review" && !task.includes("NEEDS-ORCHESTRATOR")) { paused = true; break; }
  // Leaves the test time to stop this task between two rounds.
  if (env["KIT_STOP"] === id && next.to === "review" && !existsSync(join(saved, "stopped"))) { writeFileSync(join(saved, "stopped"), ""); log("waits-to-be-stopped"); await new Promise((r) => setTimeout(r, 600_000)); }
}
const day = new Date().toISOString().slice(0, 10);
if (paused) {
  appendFileSync(taskPath, `- NEEDS-ORCHESTRATOR: the usage limit is reached; go on when it has passed? — readings: wait, stop\n`);
} else {
  if (next.to === "pass") execFileSync("git", ["-C", isolate, "apply", "--whitespace=nowarn"], { input: change() });
  appendFileSync(taskPath, `- ${day} — coder: ${next.work.rounds} rounds, ${next.work.reviews.length} reviews, ended ${next.to}${next.to === "pass" ? "" : `: ${String(next.reason).replace(/\s+/g, " ").slice(0, 300)}`}\n`);
}
git(isolate, "worktree", "remove", "--force", own);
rmSync(parent, { recursive: true, force: true });
log(paused ? "paused" : `end-${next.to}`, { rounds: next.work.rounds, reviews: next.work.reviews.length });
console.log(`RESULT: ${id} ${next.to === "pass" && !paused ? "ready" : "blocked"}`);
