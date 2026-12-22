import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const windowsText = new Set([".cs", ".csproj", ".resx", ".config", ".manifest"]);

/** The UTF-8 byte order mark, read byte for byte. */
const mark = "\xef\xbb\xbf";

/**
 * Gives every changed source file the line endings the app's files have (CRLF), except a file
 * that had only LF before; the agents' tools do not show line endings, so they mix them.
 */
export function restoreLineEndings(
  folder: string,
  paths: readonly string[],
  before: (path: string) => string | null,
): void {
  for (const path of paths) {
    const file = join(folder, path);
    if (!windowsText.has(extname(path).toLowerCase()) || !existsSync(file)) continue;
    // Byte for byte: a file in a Windows code page keeps its characters.
    const text = readFileSync(file, "latin1");
    if (text.includes("\0")) continue;
    const old = before(path);
    const unix = old !== null && old.includes("\n") && !old.includes("\r\n");
    const bom = old?.startsWith("\ufeff") === true && !text.startsWith(mark) ? mark : "";
    const restored = bom + (unix ? text.replace(/\r\n/g, "\n") : text.replace(/\r?\n/g, "\r\n"));
    if (restored !== text) writeFileSync(file, restored, "latin1");
  }
}
