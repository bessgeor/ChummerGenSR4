import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** What the engine asks for: a task, its file and the worktree it made for it. */
export const TaskRequestSchema = z.strictObject({
  task: z.string().regex(/^T\d{3,}$/),
  file: z.string().min(1),
  folder: z.string().min(1),
  /** The commit the worktree is on. */
  base: z.string().regex(/^[0-9a-f]{40,64}$/),
});
export type TaskRequest = z.infer<typeof TaskRequestSchema>;

/**
 * How the work on a task ended, with one line for its log. `wait` keeps the task's try: the engine
 * holds the task until somebody answers it, then asks again.
 */
export const TaskEndSchema = z.strictObject({
  end: z.enum(["ready", "blocked", "wait"]),
  text: z.string(),
});
export type TaskEnd = z.infer<typeof TaskEndSchema>;

/** Builds a task into its worktree. Its signal ends the work when nobody waits for it any more. */
export type BuildTask = (request: TaskRequest, signal: AbortSignal) => Promise<TaskEnd>;

export type TaskDesk = {
  /**
   * The command that the engine starts for each task. It stays the same for a folder, since the
   * engine starts a task that waited with the command it had before.
   */
  readonly command: string;
  /** The first failure of the harness itself while it built a task, or null. */
  readonly failure: () => unknown;
  /** Stops all work, and has the tasks wait that were not finished. */
  readonly close: () => Promise<void>;
};

const script = fileURLToPath(new URL("./task-command.ts", import.meta.url));

/** An address on this machine that only the user's own programs can open. */
function newAddress(): { readonly address: string; readonly remove: () => void } {
  if (process.platform === "win32")
    return { address: `\\\\.\\pipe\\harness-tasks-${randomUUID()}`, remove: () => undefined };
  const folder = mkdtempSync(join(tmpdir(), "harness-tasks-"));
  const remove = () => rmSync(folder, { recursive: true, force: true });
  return { address: join(folder, "desk"), remove };
}

/**
 * Takes the tasks the engine hands out. The engine starts one small program per task, which asks
 * here and waits, so the work itself runs in the harness: with its model limits, its records and
 * its checkpoints. `folder` holds where the desk is while it is open.
 */
export async function openTaskDesk(folder: string, build: BuildTask): Promise<TaskDesk> {
  const { address, remove } = newAddress();
  const addressFile = join(folder, "task-desk");
  const running = new Map<string, { readonly stop: AbortController; readonly done: Promise<void> }>();
  const sockets = new Set<Socket>();
  let failure: unknown = null;
  let closed = false;

  const work = async (request: TaskRequest, socket: Socket, stop: AbortController) => {
    const answer = (end: TaskEnd) => {
      if (!stop.signal.aborted) socket.end(`${JSON.stringify(end)}\n`);
    };
    try {
      answer(await build(request, stop.signal));
    } catch (error) {
      if (stop.signal.aborted) return;
      failure ??= error;
      answer({ end: "wait", text: `the harness failed: ${(error as Error).message}` });
    }
  };

  const take = async (line: string, socket: Socket) => {
    const request = TaskRequestSchema.parse(JSON.parse(line));
    // The engine asks again only when it has given up the program that asked before.
    for (let before = running.get(request.task); before; before = running.get(request.task)) {
      before.stop.abort();
      await before.done;
    }
    if (closed || socket.destroyed) return;
    const stop = new AbortController();
    socket.once("close", () => stop.abort());
    const done = work(request, socket, stop).finally(() => running.delete(request.task));
    running.set(request.task, { stop, done });
  };

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let text = "";
    socket.setEncoding("utf8").on("data", (chunk: string) => {
      const isWhole = text.includes("\n");
      text += chunk;
      if (isWhole || !text.includes("\n")) return;
      take(text, socket).catch((error: unknown) => {
        failure ??= error;
        socket.destroy();
      });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(address, resolve);
  });
  mkdirSync(folder, { recursive: true });
  writeFileSync(addressFile, address);

  const quoted = [process.execPath, "--import", import.meta.resolve("tsx"), script, addressFile];
  return {
    command: quoted.map((part) => `"${part}"`).join(" "),
    failure: () => failure,
    close: async () => {
      closed = true;
      rmSync(addressFile, { force: true });
      const ended = new Promise<void>((resolve) => server.close(() => resolve()));
      for (const { stop } of running.values()) stop.abort();
      for (const socket of sockets) socket.destroy();
      await Promise.all([...running.values()].map((item) => item.done));
      await ended;
      remove();
    },
  };
}
