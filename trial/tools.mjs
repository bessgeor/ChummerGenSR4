// Compares every pair with the JavaScript tools, each at its defaults and at its strictest, and prints one JSON line each.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import pngjs from "pngjs";
import pixelmatch from "pixelmatch";
import odiff from "odiff-bin";
import looksSame from "looks-same";
import { diff as blaze } from "@blazediff/core-native";
const { PNG } = pngjs;
const pairs = process.argv[2];
const read = (path) => PNG.sync.read(readFileSync(path));

// Two pairs more, made from the plain window: one pixel one shade off, and one pixel in the last corner.
const plain = readdirSync(pairs).find((name) => name.startsWith("Two_starts") && name.includes("window"));
if (plain) for (const [name, spot] of [["one-shade", (p) => ((p.height >> 1) * p.width + 40) * 4], ["last-corner", (p) => (p.width * p.height - 1) * 4]]) {
  const folder = join(pairs, `made_${name}`);
  if (existsSync(folder)) continue;
  mkdirSync(folder);
  const bytes = readFileSync(join(pairs, plain, "canonical.png"));
  writeFileSync(join(folder, "canonical.png"), bytes);
  const png = PNG.sync.read(bytes);
  const at = spot(png);
  png.data[at] += png.data[at] > 0 ? -1 : 1;
  writeFileSync(join(folder, "candidate.png"), PNG.sync.write(png));
}

const box = (b) => [b.left, b.top, b.right + 1, b.bottom + 1];
const tools = {
  exact: (a, b) => { const [l, r] = [read(a), read(b)]; if (l.width !== r.width || l.height !== r.height) return { outcome: "size" }; let n = 0; for (let i = 0; i < l.data.length; i += 4) if (l.data.readUInt32LE(i) !== r.data.readUInt32LE(i)) n++; return { outcome: n ? "differs" : "same", pixels: n }; },
  "pixelmatch-default": (a, b) => { const [l, r] = [read(a), read(b)]; const n = pixelmatch(l.data, r.data, null, l.width, l.height); return { outcome: n ? "differs" : "same", pixels: n }; },
  "pixelmatch-strict": (a, b) => { const [l, r] = [read(a), read(b)]; const n = pixelmatch(l.data, r.data, null, l.width, l.height, { threshold: 0, includeAA: true }); return { outcome: n ? "differs" : "same", pixels: n }; },
  "odiff-default": async (a, b) => flat(await odiff.compare(a, b, join(pairs, "../odiff.png"))),
  "odiff-strict": async (a, b) => flat(await odiff.compare(a, b, join(pairs, "../odiff.png"), { threshold: 0, failOnLayoutDiff: true, captureDiffLines: true, captureDiffCols: true })),
  "looks-same-default": async (a, b) => look(await looksSame(a, b, { shouldCluster: true, clustersSize: 18 })),
  "looks-same-strict": async (a, b) => look(await looksSame(a, b, { strict: true, ignoreAntialiasing: false, ignoreCaret: false, shouldCluster: true, clustersSize: 18 })),
  "blazediff-default": async (a, b) => blazed(await blaze(a, b)),
  "blazediff-strict": async (a, b) => blazed(await blaze(a, b, { threshold: 0, antialiasing: false })),
};
const flat = (r) => ({ outcome: r.match ? "same" : r.reason === "layout-diff" ? "size" : "differs", pixels: r.diffCount, box: r.diffCols?.length ? [r.diffCols[0], r.diffLines[0], r.diffCols.at(-1) + 1, r.diffLines.at(-1) + 1] : undefined });
const look = (r) => ({ outcome: r.equal ? "same" : "differs", regions: r.equal ? 0 : r.diffClusters?.map(box), pixels: r.differentPixels });
const blazed = (r) => ({ outcome: r.kind === "compared" ? (r.identical ? "same" : "differs") : r.kind, pixels: r.count });

for (const pair of readdirSync(pairs).sort()) {
  const report = join(pairs, pair, "report.json");
  if (existsSync(report)) {
    const ours = JSON.parse(readFileSync(report, "utf8"));
    const row = ours.rows[0];
    console.log(JSON.stringify({ tool: "ours", pair, outcome: ours.status === "clear" ? "same" : row.status === "size-mismatch" ? "size" : "differs", pixels: row?.differingPixels, regions: ours.discrepancies.map(({ core }) => [core.x, core.y, core.x + core.width, core.y + core.height]) }));
  }
  for (const [tool, run] of Object.entries(tools)) {
    const start = performance.now();
    let result;
    try { result = await run(join(pairs, pair, "canonical.png"), join(pairs, pair, "candidate.png")); } catch (error) { result = { outcome: "error", message: String(error.message).slice(0, 200) }; }
    console.log(JSON.stringify({ tool, pair, ...result, ms: Math.round(performance.now() - start) }));
  }
}
