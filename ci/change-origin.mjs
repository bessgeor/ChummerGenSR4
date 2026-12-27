// Fails unless every new change of a pull request says who decided it: `evolution`, the harness itself, or `explicit`, a person.
//   node ci/change-origin.mjs --head <commit> --known <commit> [--known <commit>…] [--branch <name>] [--repository <folder>]
//
// A commit says it in the trailer `Change-Origin`, an OpenSpec change in the line `Origin:` under the title of its
// proposal.md. Looked at are the commits of `head` that no `known` commit has, and the proposals they add. Merges are not,
// nor is a commit whose first parent lacks this file, and in a project of its own repository the harness's version: it was made before the rule, or by somebody who could not know it.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** A commit that holds one of these knows the rule. */
const rule = ["ci/change-origin.mjs", "workflow/harness-version.json"];
const origins = ["evolution", "explicit"];

/** What is wrong with the origins that were found, or null. */
function problemOf(found, name) {
  if (found.length === 0) return { missing: true, text: `has no line ${origins.map((origin) => `\`${name}: ${origin}\``).join(" or ")}` };
  if (found.length > 1) return { missing: false, text: `has ${found.length} lines \`${name}:\`` };
  return origins.includes(found[0]) ? null : { missing: false, text: `says \`${name}: ${found[0]}\`, which is neither ${origins.join(" nor ")}` };
}

/** The origins a proposal gives between its title and its first section. */
export function proposalOrigins(text) {
  const head = text.split(/^## /m)[0];
  return [...head.matchAll(/^Origin:(.*)$/gm)].map(([, value]) => value.trim());
}

/** The commits and proposals without a proper origin: `{ subject, text, missing }`. */
export function originProblems({ root, head, known }) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 27 });
  const holdsRule = (commit) => git("ls-tree", "--name-only", commit, "--", ...rule).trim() !== "";
  const format = "%H%x1f%P%x1f%s%x1f%(trailers:key=Change-Origin,valueonly,separator=%x1d)%x1e";
  const commits = git("log", "--no-merges", "--reverse", `--format=${format}`, head, "--not", ...known).split("\x1e").map((entry) => entry.trim())
    .filter((entry) => entry !== "").map((entry) => entry.split("\x1f"))
    .map(([id, parents, subject, values]) => ({ id, parent: parents.split(" ")[0], subject, found: values === "" ? [] : values.split("\x1d") }))
    .filter(({ parent }) => parent !== "" && holdsRule(parent));
  const problems = commits.flatMap(({ id, subject, found }) => {
    const problem = problemOf(found, "Change-Origin");
    return problem === null ? [] : [{ subject: `Commit ${id.slice(0, 8)} (${subject})`, ...problem }];
  });

  const proposal = /^openspec\/changes\/(?:archive\/\d{4}-\d{2}-\d{2}-)?([^/]+)\/proposal\.md$/;
  const added = new Set(commits.flatMap(({ id }) =>
    git("diff-tree", "-r", "-M", "--no-commit-id", "--name-only", "--diff-filter=A", "-z", id, "--", "openspec/changes").split("\0")
      .flatMap((file) => proposal.exec(file)?.[1] ?? [])));
  if (added.size === 0) return problems;
  for (const file of git("ls-tree", "-r", "--name-only", "-z", head, "--", "openspec/changes").split("\0")) {
    if (!added.has(proposal.exec(file)?.[1])) continue;
    const problem = problemOf(proposalOrigins(git("show", `${head}:${file}`)), "Origin");
    if (problem !== null) problems.push({ subject: file, ...problem });
  }
  return problems;
}

/** Whether a problem stops the pull request. A running harness can be older than the rule, and nobody amends its commits. */
export const isRefused = ({ missing }, branch) => !(missing && branch.startsWith("loop-"));

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const options = { known: [], branch: "" };
  for (let index = 2; index < process.argv.length; index += 2) {
    const [name, value] = [process.argv[index].replace(/^--/, ""), process.argv[index + 1]];
    if (name === "known") options.known.push(value);
    else options[name] = value;
  }
  if (!options.head || options.known.length === 0 || options.known.includes(undefined)) {
    console.error("usage: node ci/change-origin.mjs --head <commit> --known <commit> [--known <commit>…] [--branch <name>] [--repository <folder>]");
    process.exit(2);
  }
  const problems = originProblems({ ...options, root: resolve(options.repository ?? resolve(fileURLToPath(import.meta.url), "../..")) });
  const refused = problems.filter((problem) => isRefused(problem, options.branch));
  for (const problem of problems) console.log(`::${refused.includes(problem) ? "error" : "warning"}::${problem.subject} ${problem.text}`);
  if (refused.length > 0) {
    console.log("`evolution`: the harness decided the change itself. `explicit`: a person asked for it. A commit says it as a trailer: in the last paragraph of its message, beside lines like Co-Authored-By. See \"OpenSpec workflow\" in AGENTS.md.");
    process.exit(1);
  }
  console.log(`The new commits and proposals say who decided them, with ${problems.length} warnings.`);
}
