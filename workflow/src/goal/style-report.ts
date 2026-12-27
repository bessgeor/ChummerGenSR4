import type { SourceGoal } from "./goal-file.js";
import type { Patch } from "../repair/patch.js";
import { parsePatch } from "../evals/benchmark.js";

/**
 * How a change keeps to the goal's preferences. It informs the reviewer and the next plan and
 * stops nothing.
 */
export type StyleReport = {
  /** Changed files longer than preferred, with their length before (null when added). */
  readonly longFiles: readonly {
    readonly path: string;
    readonly lines: number;
    readonly before: number | null;
  }[];
  /** Added lines wider than preferred, by file. */
  readonly wideLines: readonly { readonly path: string; readonly count: number }[];
  /** Files that declare more partial types than before. */
  readonly partialTypes: readonly string[];
};

const code = (path: string) => path.endsWith(".cs") && !/\.designer\.cs$/i.test(path);
const lineCount = (text: string) => text.replace(/\r?\n$/, "").split("\n").length;
const partials = (text: string) =>
  text.match(/\bpartial\s+(?:class|struct|interface|record)\b/g)?.length ?? 0;

/**
 * Reads the changed C# files with `text`, which gives a file's text before and after the change.
 */
export function styleOf(
  goal: SourceGoal,
  patch: Patch,
  text: (path: string, side: "before" | "after") => string | null,
): StyleReport {
  const { maximumFileLines, maximumLineWidth, wholeTypes } = goal.preferences;
  const longFiles: { path: string; lines: number; before: number | null }[] = [];
  const partialTypes: string[] = [];
  for (const { path } of patch.files.filter((file) => code(file.path))) {
    const after = text(path, "after");
    if (after === null) continue;
    const before = text(path, "before");
    const lines = lineCount(after);
    if (lines > maximumFileLines) {
      longFiles.push({ path, lines, before: before === null ? null : lineCount(before) });
    }
    if (wholeTypes && partials(after) > partials(before ?? "")) partialTypes.push(path);
  }
  const wideLines = parsePatch(patch.text)
    .filter((file) => code(file.path))
    .flatMap((file) => {
      const wide = file.hunks
        .flatMap((hunk) => hunk.added)
        .filter((line) => line.replaceAll("\t", "    ").length > maximumLineWidth);
      return wide.length === 0 ? [] : [{ path: file.path, count: wide.length }];
    });
  return { longFiles, wideLines, partialTypes };
}

export function describeStyle(style: StyleReport): string[] {
  const lines = [
    ...style.longFiles.map(
      (file) => `${file.path} has ${file.lines} lines (${file.before ?? "new"} before)`,
    ),
    ...style.wideLines.map((file) => `${file.path}: ${file.count} added lines are too wide`),
    ...style.partialTypes.map((path) => `${path} declares another partial type`),
  ];
  return lines.length === 0 ? ["The change keeps to every preference."] : lines;
}
