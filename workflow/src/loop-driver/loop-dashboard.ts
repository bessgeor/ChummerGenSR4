import { spawn, type ChildProcess } from "node:child_process";
import type { SupervisorDependencies } from "./supervise-loop.js";

export const noDashboardOption = "--no-dashboard";

/** The most memory the dashboard's JavaScript may take, so that a page left open for days cannot take the loop's. */
const maximumHeapMegabytes = 1024;

/**
 * The dashboard beside a loop, in a process of its own: whatever becomes of it, the loop goes on. It ends by itself when its
 * channel to this process closes, so also when this process is killed or its console window is closed.
 */
export class LoopDashboard {
  private child: ChildProcess | null = null;

  constructor(private readonly script: string, private readonly folder: string, private readonly log: (line: string) => void) {}

  /** Starts it unless it runs. */
  start(): void {
    if (this.child !== null) return;
    let child: ChildProcess;
    try {
      child = spawn(process.execPath, [`--max-old-space-size=${maximumHeapMegabytes}`, "--import", "tsx", this.script], {
        cwd: this.folder, stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: false,
      });
    } catch (error) {
      this.log(`The dashboard could not be started: ${(error as Error).message}. The loop goes on without it.`);
      return;
    }
    this.child = child;
    // Neither the process nor the channel keeps this process from ending.
    child.unref();
    child.channel?.unref();
    const ended = (how: string | null) => {
      if (this.child !== child) return;
      this.child = null;
      if (how !== null) this.log(`The dashboard ${how}. The loop goes on without it; \`npm run dashboard\` starts one.`);
    };
    child.once("error", (error) => ended(`could not be started: ${error.message}`));
    // 0: another dashboard serves the page, or Ctrl+C, which reaches both.
    child.once("exit", (status, signal) => ended(status === 0 ? null : `ended (${status ?? signal})`));
  }

  /** Lets it end and returns whether it ran; the next start starts a new one, which waits for its port. */
  stop(): boolean {
    const child = this.child;
    this.child = null;
    if (child?.connected === true) child.disconnect();
    return child !== null;
  }
}

/** The supervisor with a dashboard: every process of the loop finds one running, and a changed program a new one. */
export function withDashboard(dependencies: SupervisorDependencies, dashboard: Pick<LoopDashboard, "start" | "stop">): SupervisorDependencies {
  const renewed = <Request, Result extends { readonly goOn: boolean }>(work: (request: Request) => Promise<Result>) => async (request: Request) => {
    const result = await work(request);
    if (result.goOn) dashboard.stop();
    return result;
  };
  return {
    ...dependencies, repair: renewed(dependencies.repair), develop: renewed(dependencies.develop),
    run: (...run) => {
      dashboard.start();
      return dependencies.run(...run);
    },
  };
}
