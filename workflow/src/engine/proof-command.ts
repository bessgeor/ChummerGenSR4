// The check that GSD Path runs in a worktree before it takes a task in, and for the whole project. It only confirms that
// the harness's checks passed on exactly the code that lies there; without that proof it fails:
//   node --import tsx workflow/src/engine/proof-command.ts <folder of the proofs> <task|whole>
import { z } from "zod";
import { codeTreeOfFiles, findProof, proofScopes } from "./proofs.js";

const ArgumentsSchema = z.tuple([z.string().min(1), z.enum(proofScopes)]);
const [folder, scope] = ArgumentsSchema.parse(process.argv.slice(2));
const tree = codeTreeOfFiles(process.cwd());
const proof = findProof(folder, scope, tree);
if (proof === null) {
  const what = scope === "whole" ? "All checks together" : "The checks of a task";
  console.error(`${what} did not pass on exactly this code (tree ${tree}).`);
  process.exitCode = 1;
} else {
  console.log(`Checked by the harness: ${proof.of}, tree ${tree}, ${proof.provenUtc}`);
}
