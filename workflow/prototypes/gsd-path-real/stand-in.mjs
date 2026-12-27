// Stands in for the Claude CLI when the prototype is tried without a model.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const prompt = readFileSync(0, "utf8");
const answers = {
  duration: `export function parseDuration(t) { const m = /^\\s*(?:(\\d+)h)?\\s*(?:(\\d+)m)?\\s*$/.exec(t); if (!m || (!m[1] && !m[2])) throw new RangeError(t); return 60 * (m[1] ?? 0) + Number(m[2] ?? 0); }\n`,
  csv: `export function parseLine(l) { const o = []; let f = "", q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { f += c; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ",") { o.push(f); f = ""; } else f += c; } if (q) throw new SyntaxError("open quote"); return [...o, f]; }\n`,
  total: `import { parseDuration } from "./duration.mjs";\nexport const totalMinutes = (es) => es.reduce((s, e, i) => { try { return s + parseDuration(e.time); } catch { throw new RangeError("entry " + (i + 1)); } }, 0);\n`,
  table: `import { parseLine } from "./csv.mjs";\nexport function readTable(t) { const ls = t.split(/\\r?\\n/); if (ls.at(-1) === "") ls.pop(); const [h, ...r] = ls.map(parseLine); return r.map((f, i) => { if (f.length !== h.length) throw new SyntaxError("line " + (i + 2)); return Object.fromEntries(h.map((k, j) => [k, f[j]])); }); }\n`,
};
await new Promise((r) => setTimeout(r, 1500));
let answer = { verdict: "approve", findings: [] };
if (prompt.startsWith("You are the developer")) {
  const name = /Change only src\/(\w+)\.mjs/.exec(prompt)[1];
  mkdirSync("src", { recursive: true });
  // The first answer to csv is wrong, so that the check sends it back.
  writeFileSync(`src/${name}.mjs`, name === "csv" && !prompt.includes("It was sent back") ? "export const parseLine = (l) => l.split(',');\n" : answers[name]);
  answer = { made: true, reason: "", summary: `wrote ${name}` };
}
console.log(JSON.stringify({ type: "result", structured_output: answer, total_cost_usd: 0 }));
