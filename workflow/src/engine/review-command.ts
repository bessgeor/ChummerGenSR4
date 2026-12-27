// The command that GSD Path starts as the reviewer of a wave, with its brief on standard input. The
// harness has the verdict already, from its own checks of the same commit, and this hands it over:
//   node --import tsx workflow/src/engine/review-command.ts <folder with the harness's reviews>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { reviewFile } from "./wave-review.js";

const brief = readFileSync(0, "utf8");
const found = (pattern: RegExp, what: string) => {
  const match = pattern.exec(brief);
  if (match === null) throw new Error(`The brief names no ${what}.`);
  return match;
};
const [, wave, cycle] = found(/reviewer for GSD Path wave (\d+), cycle (\d+)/, "wave");
const base = found(/at the recorded review base ([0-9a-f]+)\.\r?$/m, "review base")[1]!;
const output = found(/^Write exactly this output file: (.+?)\r?$/m, "output file")[1]!;
// Without a review of exactly this commit it fails, and GSD Path takes no verdict.
const kept = readFileSync(
  join(process.argv[2]!, reviewFile(base, Number(wave), Number(cycle))),
  "utf8",
);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, kept);
console.log(/^Wave verdict: .*$/m.exec(kept)![0]);
