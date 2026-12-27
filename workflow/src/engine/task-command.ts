// The command that GSD Path starts for each task, in the task's worktree and with its brief on
// standard input. It hands the task to the harness that started the build and says how it ended:
//   node --import tsx workflow/src/engine/task-command.ts <file with the address of the harness's task desk>
import { appendFileSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { TaskEndSchema, type TaskEnd, type TaskRequest } from "./task-desk.js";

function readBrief(text: string): TaskRequest {
  const found = (pattern: RegExp, what: string) => {
    const value = pattern.exec(text)?.[1];
    if (value === undefined) throw new Error(`The brief names no ${what}.`);
    return value;
  };
  return {
    task: found(/coder for GSD Path task (T\d+)/, "task"),
    file: found(/^Task file: (.+?)\r?$/m, "task file"),
    folder: process.cwd(),
    base: found(/^Recorded base: ([0-9a-f]+)\r?$/m, "base"),
  };
}

/** The harness's answer; without one the task waits, since its work goes on where it stopped. */
function ask(addressFile: string, request: TaskRequest): Promise<TaskEnd> {
  return new Promise((resolve) => {
    const gone = () => resolve({ end: "wait", text: "the harness stopped before it answered" });
    let text = "";
    let address: string;
    try {
      address = readFileSync(addressFile, "utf8");
    } catch {
      return gone();
    }
    const socket = connect(address, () => socket.write(`${JSON.stringify(request)}\n`));
    socket.setEncoding("utf8").on("data", (chunk: string) => (text += chunk));
    socket.on("error", gone);
    socket.on("close", () => {
      if (!text.endsWith("\n")) return gone();
      resolve(TaskEndSchema.parse(JSON.parse(text)));
    });
  });
}

const request = readBrief(readFileSync(0, "utf8"));
const { end, text } = await ask(process.argv[2]!, request);
const said = text.replace(/\s+/g, " ").trim();
// GSD Path takes a log line with this mark for a question, and keeps the task until its answer.
const line =
  end === "wait"
    ? `- NEEDS-ORCHESTRATOR: ${said}; go on? — readings: go on, stop`
    : `- ${new Date().toISOString().slice(0, 10)} — coder: ${said}`;
const before = readFileSync(request.file, "utf8");
appendFileSync(request.file, `${before.endsWith("\n") ? "" : "\n"}${line}\n`);
console.log(`RESULT: ${request.task} ${end === "ready" ? "ready" : "blocked"}`);
