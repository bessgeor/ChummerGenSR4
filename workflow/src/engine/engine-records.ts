import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { engineRecords } from "./proofs.js";

/** Files by path from the project's folder, with / between folders. */
export type EngineRecords = Readonly<Record<string, string>>;

/** The engine's records as they lie in the project, committed or not. */
export function readRecords(project: string): EngineRecords {
  const names = readdirSync(join(project, engineRecords), { recursive: true, withFileTypes: true });
  return Object.fromEntries(
    names
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [
        path.slice(project.length + 1).replaceAll("\\", "/"),
        readFileSync(path, "utf8"),
      ]),
  );
}

export function writeRecord(project: string, path: string, text: string): void {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), text);
}
