import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { renameWithRetry } from "../host/rename-with-retry.js";

/**
 * Writes a JSON document through a temporary file renamed into place: a process stopped midway leaves the earlier document,
 * never a truncated one. On Windows the rename fails while another process, such as the dashboard, reads the document, so
 * it is tried again at short intervals for about 5 s.
 */
export function writeDocument(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameWithRetry(temporary, path, { attempts: 200, firstDelayMs: 5, maximumDelayMs: 25 });
}
