import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { harnessRoot } from "../harness-root.js";
import { projectRoot } from "../project-root.js";
import { appOptions } from "./app-options.js";

// `npm run parity`: builds the capture runner and starts it on the project's app, with the options
// given. A later option replaces an earlier one, so a person can still name another executable.
const project = join(harnessRoot, "parity", "src", "Parity.Capture");
const run = spawnSync(
  "dotnet",
  [
    ...["run", "--project", project, "-c", "Release", "--"],
    ...appOptions,
    ...["--repo-root", projectRoot],
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
if (run.error !== undefined) console.error(`The capture runner did not start: ${run.error.message}`);
process.exitCode = run.status ?? 3;
