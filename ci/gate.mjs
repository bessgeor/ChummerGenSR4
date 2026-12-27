// Fails unless every planned job passed and every other job was skipped.
//   NEEDS='<the "needs" context as JSON>' PULL_REQUEST=<whether it runs for one> PROPOSAL=<whether the branch is a proposal of the loop> node ci/gate.mjs
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The jobs that did not end as planned. */
export function notAsPlanned(needs, { proposal = false, pullRequest = false } = {}) {
  if (needs.plan?.result !== "success") return ["plan"];
  const { shards, projectShards, ...jobs } = JSON.parse(needs.plan.outputs.plan);
  const planned = { ...jobs, workflow: shards.length > 0, "project-tests": projectShards.length > 0, proposal, origin: pullRequest };
  return Object.keys(needs).filter((job) => job !== "plan" && needs[job].result !== (planned[job] ? "success" : "skipped"));
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const needs = JSON.parse(process.env.NEEDS);
  for (const [job, { result }] of Object.entries(needs)) console.log(`${job}: ${result}`);
  const problems = notAsPlanned(needs, { proposal: process.env.PROPOSAL === "true", pullRequest: process.env.PULL_REQUEST === "true" });
  if (problems.length > 0) {
    console.error(`::error::Not as planned: ${problems.join(", ")}`);
    process.exit(1);
  }
}
