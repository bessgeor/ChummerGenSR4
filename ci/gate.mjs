// Fails unless every planned job passed and every other job was skipped.
//   NEEDS='<the "needs" context as JSON>' node ci/gate.mjs
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The jobs that did not end as planned. */
export function notAsPlanned(needs) {
  if (needs.plan?.result !== "success") return ["plan"];
  const { shards, ...jobs } = JSON.parse(needs.plan.outputs.plan);
  const planned = { ...jobs, workflow: shards.length > 0 };
  return Object.keys(needs).filter((job) => job !== "plan" && needs[job].result !== (planned[job] ? "success" : "skipped"));
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const needs = JSON.parse(process.env.NEEDS);
  for (const [job, { result }] of Object.entries(needs)) console.log(`${job}: ${result}`);
  const problems = notAsPlanned(needs);
  if (problems.length > 0) {
    console.error(`::error::Not as planned: ${problems.join(", ")}`);
    process.exit(1);
  }
}
