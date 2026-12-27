import { SetupError } from "./setup-error.js";

/** The exit status of a setup error, the same for every command. */
const setupErrorStatus = 3;

/**
 * A value the program needs before a command can catch anything, since modules read it while they
 * load. A setup error ends the process here with its own status: Node's would be 1, which reads as
 * visual differences.
 */
export function readAtStart<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    console.error(`Setup error: ${error.message}`);
    process.exit(setupErrorStatus);
  }
}
