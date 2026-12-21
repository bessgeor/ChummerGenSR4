import { existsSync, statSync } from "node:fs";

/** Keeps what was read from a file until the file's size or time changes, so a page that polls reads only what changed. */
export class FileCache {
  private readonly kept = new Map<string, { readonly stamp: string; readonly value: unknown }>();

  /** What `read` gives for the file, or null when the file does not exist. A read that fails is not kept. */
  read<T>(path: string, read: (path: string) => T): T | null {
    if (!existsSync(path)) {
      this.kept.delete(path);
      return null;
    }
    // Taken before the read: a file that changes meanwhile is read again the next time.
    const { mtimeMs, size } = statSync(path);
    const stamp = `${mtimeMs}/${size}`;
    const kept = this.kept.get(path);
    if (kept?.stamp === stamp) return kept.value as T;
    const value = read(path);
    this.kept.set(path, { stamp, value });
    return value;
  }
}
