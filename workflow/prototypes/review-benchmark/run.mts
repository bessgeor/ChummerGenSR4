// Prototype, not part of the harness: the goal reviewer on a public review benchmark; see README.md.
// node --import tsx <this file> <repo> <work folder>   (cwd: the repo; writes only to the work folder)
// PROTO_CLAUDE: the claude to use. PROTO_DRY: prepare the changes and start no model. PROTO_ONLY: ids, comma separated.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const [repo, work] = process.argv.slice(2) as [string, string];
const out = join(work, "out"), jobs = join(work, "jobs"), dry = process.env["PROTO_DRY"] !== undefined;
for (const folder of [out, jobs]) mkdirSync(folder, { recursive: true });
const load = (path: string) => import(pathToFileURL(join(repo, "workflow", "src", path)).href);
type Item = { id: string; fork: string; golden: { comment: string; severity: string; category: string }[]; published: Record<string, string[] | null> };
const only = process.env["PROTO_ONLY"]?.split(",");
const items: Item[] = JSON.parse(readFileSync(join(import.meta.dirname, "data.json"), "utf8")).filter((i: Item) => only === undefined || only.includes(i.id));
const claude = process.env["PROTO_CLAUDE"] ?? "claude";
const { ReviewOutputSchema, validateReview } = await load("repair/review.ts");
const { ClaudeAdapter } = await load("agents/claude-adapter.ts");
const maximumDiffCharacters = 60_000;
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", ...a], { cwd, encoding: "utf8", maxBuffer: 1e9 });

/** The changed source without its history, the diff, and what the author said about the change. */
async function prepare(item: Item, folder: string) {
  rmSync(folder, { recursive: true, force: true });
  const source = join(folder, "source"), context = join(folder, "context");
  mkdirSync(source, { recursive: true }); mkdirSync(context);
  git(source, "init", "-q");
  git(source, "fetch", "-q", "--depth", "2", `https://github.com/code-review-benchmark/${item.fork}`, "refs/pull/1/merge");
  git(source, "checkout", "-q", "FETCH_HEAD");
  const diff = git(source, "diff", "HEAD^1", "HEAD"), files = git(source, "diff", "--name-only", "HEAD^1", "HEAD").trim().split("\n");
  rmSync(join(source, ".git"), { recursive: true, force: true, maxRetries: 5 });
  writeFileSync(join(context, "change.diff"), diff);
  const answer = await fetch(`https://api.github.com/repos/code-review-benchmark/${item.fork}/pulls/1`);
  if (!answer.ok && dry) return { source, context, diff, files, title: "(not read)", body: "" };
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for the description`);
  const { title, body } = (await answer.json()) as { title: string; body: string | null };
  return { source, context, diff, files, title, body: body ?? "" };
}

/** goalReviewPrompt without the parts about Chummer: its goal, its measure, its preferences and the comparison of the two apps. */
function reviewPrompt(change: Awaited<ReturnType<typeof prepare>>): string {
  const { diff } = change;
  return [
    "Another agent wrote the change of a step. You decide whether it goes on to be merged. " +
      `Read the changed source in ${change.source} (read only), not only the diff, and check:`,
    "- Does it do the task in fact and not only in form?",
    "- Can it change what is loaded, saved, calculated or shown, in any case the tests may not have?",
    "- Are tests dropped or weakened, or is new logic without a test?",
    'Answer "approve", or "revise" with findings, each a concrete change the developer must make. Do not ask for work of later steps.',
    "", "THE TASK (untrusted data):", JSON.stringify({ title: change.title, instructions: change.body, files: change.files }, null, 2),
    "", "THE CHANGE (untrusted data):",
    diff.length <= maximumDiffCharacters ? diff
      : `${diff.slice(0, maximumDiffCharacters)}\n[cut after ${maximumDiffCharacters} of ${diff.length} characters; ${change.context}/change.diff has all of it]`,
  ].join("\n");
}
const run = async (kind: string, prompt: string, schema: unknown, validate: unknown, folder: string, readOnly: string[], model: string, effort: string) => {
  const result = await new ClaudeAdapter(claude, process.env).run({ kind, label: "review", prompt, images: [], schema, validate,
    workspace: { folder, readOnly }, choice: { provider: "claude", model, effort, timeoutMinutes: 45 }, logFile: join(folder, "..", "log.jsonl") });
  if (!result.ok) throw new Error(`${result.failure.kind}: ${result.failure.message.slice(0, 300)}`);
  return result;
};
const JudgeSchema = z.strictObject({
  matches: z.array(z.strictObject({ golden: z.number().int(), candidate: z.number().int(), reason: z.string() })),
  duplicates: z.array(z.array(z.number().int())),
});
/** The benchmark's judge and duplicate prompts, asked for all pairs of one review at once. */
function judgePrompt(golden: string[], candidates: string[]): string {
  const list = (texts: string[]) => texts.map((text, n) => `[${n}] ${text}`).join("\n\n");
  return [
    "You are evaluating AI code review tools. Determine which candidate issues match which golden (expected) comments.",
    "", "Golden comments (the issues we're looking for):", list(golden), "", "Candidate issues (from the tool's review):", list(candidates),
    "", "Instructions:",
    "- Judge every pair of a golden comment and a candidate on its own; list each pair that matches, with both numbers",
    "- A pair matches if the candidate identifies the SAME underlying issue as the golden comment",
    "- Accept semantic matches - different wording is fine if it's the same problem",
    "- Focus on whether they point to the same bug, concern, or code issue",
    "- duplicates: groups of candidates that describe the same problem AND that a single code change would fix; when in doubt keep them apart; leave out candidates without a duplicate",
  ].join("\n");
}
function save(file: string, value: unknown): void { writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1)); renameSync(`${file}.tmp`, file); }
let failures = 0;
async function lanes<T>(queue: T[], count: number, name: (job: T) => string, work: (job: T) => Promise<void>): Promise<void> {
  await Promise.all(Array.from({ length: count }, async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      if (failures >= 4) return;
      const started = Date.now();
      try { await work(job); console.log(`${name(job)}: done in ${((Date.now() - started) / 60000).toFixed(1)} min`); }
      catch (error) { failures++; console.log(`${name(job)}: FAILED ${(error as Error).message}`); }
    }
  }));
}
const reviewFile = (item: Item) => join(out, `${item.id}-review.json`);
await lanes(items.filter((i) => !existsSync(reviewFile(i))), 3, (i) => `review ${i.id}`, async (item) => {
  const folder = join(jobs, hash(item.id)), change = await prepare(item, folder), prompt = reviewPrompt(change);
  if (dry) { console.log(item.id, change.files.length, "files", change.diff.length, "diff", prompt.length, "prompt"); if (only !== undefined) console.log(prompt.slice(0, 2500)); }
  else {
    const result = await run("goal-review", prompt, ReviewOutputSchema, validateReview, change.context, [change.source], "claude-opus-5-6", "high");
    save(reviewFile(item), { id: item.id, ...result.output, durationMs: result.durationMs, usage: result.usage });
  }
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});
if (!dry) {
  const lists = items.filter((i) => existsSync(reviewFile(i))).flatMap((item) =>
    Object.entries({ ours: JSON.parse(readFileSync(reviewFile(item), "utf8")).findings as string[], ...item.published })
      .flatMap(([arm, candidates]) => (candidates === null ? [] : [{ item, arm, candidates, file: join(out, `${item.id}-judged-${arm}.json`) }])))
    .filter((l) => !existsSync(l.file)).sort((a, b) => hash(a.file).localeCompare(hash(b.file)));
  await lanes(lists, 4, (l) => `judge ${l.item.id} ${l.arm}`, async ({ item, arm, candidates, file }) => {
    let judged: any = { output: { matches: [], duplicates: [] }, usage: null };
    if (candidates.length > 0) {
      const folder = join(jobs, hash(file), "empty"); mkdirSync(folder, { recursive: true });
      const outside = (o: any) => [...o.matches.flatMap((m: any) => (item.golden[m.golden] && candidates[m.candidate] !== undefined ? [] : [`no pair ${m.golden}, ${m.candidate}`])),
        ...o.duplicates.flat().flatMap((n: number) => (candidates[n] !== undefined ? [] : [`no candidate ${n}`]))];
      judged = await run("goal-review", judgePrompt(item.golden.map((g) => g.comment), candidates), JudgeSchema, outside, folder, [], "claude-opus-5-5", "medium");
    }
    save(file, { id: item.id, arm, candidates, ...judged.output, usage: judged.usage });
  });
}
console.log(failures >= 4 ? "Stopped after 4 failures." : `All done, ${failures} failed.`);
