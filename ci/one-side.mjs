// Leaves the files of one side in a checkout, so that what runs there cannot read the other's.
//   node ci/one-side.mjs harness|project <checkout>
// Only for a checkout of CI: it deletes tracked files. The folder is always named, and one with uncommitted changes is
// refused, so that it is never somebody's work.
import { execFileSync } from "node:child_process";
import { readdirSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readOwnership, sides, sidesOf } from "./ownership.mjs";

const git = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 27 });

/** Deletes the tracked files of the other side and says how many. */
export function keepSide(root, side) {
  if (!sides.includes(side)) throw new Error(`A side is ${sides.join(" or ")}, not '${side}'`);
  if (git(root, "status", "--porcelain", "--untracked-files=no") !== "") throw new Error(`${root} has uncommitted changes`);
  const list = readOwnership(root);
  const others = git(root, "ls-files", "-z").split("\0").filter((file) => file !== "" && !sidesOf(file, list).includes(side));
  for (const file of others) {
    rmSync(join(root, file));
    // A repository holds no empty folders.
    for (let folder = dirname(join(root, file)); folder !== root && readdirSync(folder).length === 0; folder = dirname(folder)) rmdirSync(folder);
  }
  return others.length;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [side, checkout] = process.argv.slice(2);
  if (side === undefined || checkout === undefined) {
    console.error("usage: node ci/one-side.mjs harness|project <checkout>");
    process.exit(2);
  }
  console.log(`${keepSide(resolve(checkout), side)} files that are not the ${side}'s are gone from ${checkout}`);
}
