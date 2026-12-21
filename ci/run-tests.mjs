// Runs workflow test files, each in its own process and several at a time, and stores each one's line coverage.
//   node ci/run-tests.mjs <output folder> <test file>...     (CI_TEST_PROCESSES: how many at a time)
// A file's coverage goes to <output folder>/<name>.lcov with the test file and its input key in the first line.
// Exit status: 0 every file passed, 1 a file failed, 2 wrong usage.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, posix, resolve } from "node:path";
import { inputKey, readCheckout } from "./plan.mjs";

const root = resolve(import.meta.dirname, "..");
const [outputArgument, ...tests] = process.argv.slice(2);
if (outputArgument === undefined || tests.length === 0) {
  console.error("usage: node ci/run-tests.mjs <output folder> <test file>...");
  process.exit(2);
}
const output = resolve(outputArgument);
mkdirSync(output, { recursive: true });
const checkout = readCheckout(root);
const processes = Math.max(1, Number(process.env.CI_TEST_PROCESSES) || availableParallelism() - 1);

function run(test) {
  const lcov = join(output, `${posix.basename(test, ".ts")}.lcov`);
  rmSync(lcov, { force: true });
  const args = [
    "--import", "tsx", "--test", "--experimental-test-coverage", "--test-coverage-include=workflow/src/**",
    "--test-reporter=tap", "--test-reporter-destination=stdout", "--test-reporter=lcov", `--test-reporter-destination=${lcov}`, test,
  ];
  const started = Date.now();
  return new Promise((done) => {
    const chunks = [];
    const finish = (problem) => {
      if (problem === null) {
        // The key comes first, so that a file cut short is never taken for a stored result.
        writeFileSync(lcov, `TN:${test} ${inputKey(test, checkout)}\n${readFileSync(lcov, "utf8").replaceAll("\\", "/")}`);
      } else rmSync(lcov, { force: true });
      console.log(`::group::${problem === null ? "ok  " : "FAIL"} ${test} ${((Date.now() - started) / 1000).toFixed(1)} s`);
      // The coverage table repeats what the report shows.
      console.log(Buffer.concat(chunks).toString("utf8").split("\n").filter((line) => !/^# .*\|/.test(line)).join("\n"));
      console.log("::endgroup::");
      done(problem === null ? null : `${test} (${problem})`);
    };
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    child.on("error", (error) => finish(error.message));
    child.on("close", (code, signal) => finish(code === 0 ? null : signal ?? `exit ${code}`));
  });
}

const queue = [...tests];
const failed = [];
await Promise.all(Array.from({ length: Math.min(processes, tests.length) }, async () => {
  for (let test = queue.shift(); test !== undefined; test = queue.shift()) {
    const problem = await run(test);
    if (problem !== null) failed.push(problem);
  }
}));
if (failed.length > 0) {
  console.error(`::error::${failed.length} of ${tests.length} test files failed: ${failed.join(", ")}`);
  process.exit(1);
}
console.log(`${tests.length} test files passed`);
