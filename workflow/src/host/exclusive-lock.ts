import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { SetupError } from "./setup-error.js";

/**
 * Takes an exclusive lock on a lock database and returns its release. The lock is held by the operating system on an
 * open transaction, so it ends with the process that holds it, killed or not, and no file is left to judge abandoned.
 * A holder that keeps the lock for `waitMilliseconds` (by default none: it is not waited for) is a setup error beginning
 * with `held`.
 */
export function acquireExclusiveLock(lock: string, held: string, waitMilliseconds = 0): () => void {
  mkdirSync(dirname(lock), { recursive: true });
  const database = new Database(lock, { timeout: waitMilliseconds });
  try {
    database.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    database.close();
    if ((error as { code?: string }).code === "SQLITE_BUSY") throw new SetupError(`${held}: another process holds ${lock}.`);
    throw error;
  }
  return () => {
    try {
      database.exec("ROLLBACK");
    } finally {
      database.close();
    }
  };
}
