import { join } from "node:path";
import { delay } from "./desktop-lane.js";
import { tryExclusiveLock } from "./exclusive-lock.js";
import { SetupError } from "./setup-error.js";

/** Places that the processes of one checkout share, each a lock that ends with the process that holds it. */
export class SharedSlots {
  constructor(private readonly folder: string, private readonly name: string, private readonly pollMilliseconds = 1000) {}

  /** Waits for one of `size` places and returns its release; a wait that is no longer wanted (`giveUp`) ends without one. */
  async acquire(size: number, label: string, options: { readonly signal?: AbortSignal | undefined; readonly giveUp?: (() => boolean) | undefined } = {}): Promise<() => void> {
    for (;;) {
      if (options.signal?.aborted === true) throw new SetupError(`${label}: not started because the run was stopped while it waited for its turn.`);
      if (options.giveUp?.() === true) return () => undefined;
      for (let place = 1; place <= size; place++) {
        const release = tryExclusiveLock(join(this.folder, `${this.name}-${place}.lock`));
        if (release !== null) return release;
      }
      // An abort ends the wait early and is answered above.
      await delay(this.pollMilliseconds, options.signal).catch(() => undefined);
    }
  }
}
