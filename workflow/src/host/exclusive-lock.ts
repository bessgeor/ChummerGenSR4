import Database from "better-sqlite3";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { SetupError } from "./setup-error.js";

/**
 * Takes an exclusive lock on a lock database and returns its release. The lock is held by the operating system on an
 * open transaction, so it ends with the process that holds it, killed or not, and no file is left to judge abandoned.
 * A holder that keeps the lock for `waitMilliseconds` (by default none: it is not waited for) is a setup error beginning
 * with `held`.
 */
export function acquireExclusiveLock(lock: string, held: string, waitMilliseconds = 0): () => void {
  const release = tryExclusiveLock(lock, waitMilliseconds);
  if (release === null) throw new SetupError(`${held}: another process holds ${lock}.`);
  return release;
}

/** The same, or null when the lock is held. */
export function tryExclusiveLock(lock: string, waitMilliseconds = 0): (() => void) | null {
  mkdirSync(dirname(lock), { recursive: true });
  const database = new Database(lock, { timeout: waitMilliseconds });
  try {
    database.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    database.close();
    if ((error as { code?: string }).code === "SQLITE_BUSY") return null;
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

/**
 * Whether a process holds the exclusive lock `lock`. The look takes a shared lock for one read, so a process that takes
 * the lock while others may look waits for it a moment (`waitMilliseconds`) instead of failing at once.
 */
export function exclusivelyLocked(lock: string): boolean {
  if (!existsSync(lock)) return false;
  const database = new Database(lock, { readonly: true, timeout: 0 });
  try {
    database.prepare("SELECT 1 FROM sqlite_master LIMIT 1").get();
    return false;
  } catch (error) {
    if ((error as { code?: string }).code === "SQLITE_BUSY") return true;
    throw error;
  } finally {
    database.close();
  }
}
