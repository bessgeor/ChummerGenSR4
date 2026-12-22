import { existsSync, globSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentJob } from "./agent-job.js";

type ToolResultContent = Exclude<Anthropic.Beta.Messages.BetaToolResultBlockParam["content"], undefined>;

/** What a tool call gives back to the model: its content, and whether it failed. */
export type ToolOutcome = { readonly content: ToolResultContent; readonly isError: boolean };

const readLimit = 2000;
const lineLimit = 2000;
const fileSizeLimit = 2 * 1024 * 1024;
const matchLimit = 500;
/** The most files a Glob or Grep walks, and the longest line Grep tests, so one search cannot hold the process for long. */
const walkLimit = 20_000;
const grepLineLimit = 10_000;
const imageTypes: Readonly<Record<string, "image/png" | "image/jpeg" | "image/gif" | "image/webp">> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
};

const ReadInput = z.object({ file_path: z.string().min(1), offset: z.number().int().min(1).optional(), limit: z.number().int().min(1).optional() });
const GlobInput = z.object({ pattern: z.string().min(1), path: z.string().min(1).optional() });
const GrepInput = z.object({
  pattern: z.string().min(1), path: z.string().min(1).optional(), glob: z.string().min(1).optional(),
  case_insensitive: z.boolean().optional(), output_mode: z.enum(["files_with_matches", "content"]).optional(),
});
const EditInput = z.object({ file_path: z.string().min(1), old_string: z.string().min(1), new_string: z.string(), replace_all: z.boolean().optional() });
const WriteInput = z.object({ file_path: z.string().min(1), content: z.string() });

const pathProperty = { type: "string", description: "Absolute path, or a path relative to the working folder." } as const;

const readOnlyTools: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "Read",
    description: `Reads a file: text with line numbers (up to ${readLimit} lines from offset), or an image (png, jpg, gif, webp) to look at.`,
    input_schema: { type: "object", properties: { file_path: pathProperty, offset: { type: "integer", minimum: 1 }, limit: { type: "integer", minimum: 1 } }, required: ["file_path"] },
  },
  {
    name: "Glob",
    description: `Lists the files that match a glob pattern (such as **/*.cs), under path or the working folder; at most ${matchLimit}.`,
    input_schema: { type: "object", properties: { pattern: { type: "string" }, path: pathProperty }, required: ["pattern"] },
  },
  {
    name: "Grep",
    description: "Searches file contents with a JavaScript regular expression under path (a folder or a file) or the working folder. "
      + "output_mode files_with_matches (default) lists files; content lists path:line:text.",
    input_schema: {
      type: "object",
      properties: {
        pattern: { type: "string" }, path: pathProperty, glob: { type: "string", description: "Only files matching this glob, such as *.cs." },
        case_insensitive: { type: "boolean" }, output_mode: { type: "string", enum: ["files_with_matches", "content"] },
      },
      required: ["pattern"],
    },
  },
];

const writeTools: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "Edit",
    description: "Replaces old_string with new_string in a file of the working folder. old_string must occur exactly once unless replace_all is true.",
    input_schema: {
      type: "object",
      properties: { file_path: pathProperty, old_string: { type: "string" }, new_string: { type: "string" }, replace_all: { type: "boolean" } },
      required: ["file_path", "old_string", "new_string"],
    },
  },
  {
    name: "Write",
    description: "Writes a whole file in the working folder, replacing it if it exists.",
    input_schema: { type: "object", properties: { file_path: pathProperty, content: { type: "string" } }, required: ["file_path", "content"] },
  },
];

/** The file tools a job gets, as the CLI gives them: reading and searching, and for a writable job editing and writing. */
export function fileTools<T>(job: AgentJob<T>): Anthropic.Beta.Messages.BetaTool[] {
  return job.workspace.writable === true ? [...readOnlyTools, ...writeTools] : [...readOnlyTools];
}

class ToolError extends Error {}

const caseless = process.platform === "win32";
const key = (path: string) => (caseless ? path.toLowerCase() : path);

function isDanglingLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink() && !existsSync(path);
  } catch {
    return false;
  }
}

/**
 * The real path of `path`, or of its nearest existing folder with the rest appended, so links cannot lead out; a
 * link that leads nowhere is refused, since writing through it would create its target wherever it points.
 */
function realPath(path: string): string {
  let existing = path;
  const rest: string[] = [];
  while (!existsSync(existing)) {
    if (isDanglingLink(existing)) throw new ToolError(`${path} goes through a link that leads nowhere.`);
    const parent = dirname(existing);
    if (parent === existing) break;
    rest.unshift(existing.slice(parent.length).replace(/^[\\/]+/, ""));
    existing = parent;
  }
  const real = existsSync(existing) ? realpathSync(existing) : existing;
  return rest.length === 0 ? real : resolve(real, ...rest);
}

/** Whether a path inside `root` is in, or is, a git folder or a worktree's `.git` file, which no job may touch. */
function inGitFolder(root: string, path: string): boolean {
  return relative(key(root), key(path)).split(/[\\/]/).some((part) => part.toLowerCase() === ".git");
}

function isInside(root: string, path: string): boolean {
  const between = relative(key(root), key(path));
  return between === "" || (!between.startsWith(`..${sep}`) && between !== ".." && !isAbsolute(between));
}

/**
 * Runs the file tools of one job, confined to its folders: reads in the working folder and the read-only folders,
 * changes only in the working folder of a writable job. Every path the model gives is untrusted.
 */
export class FileTools {
  private readonly readable: string[];
  private readonly writable: string | null;
  /** Whether an Edit or Write of this job changed a file. */
  changed = false;

  constructor(private readonly job: Pick<AgentJob<unknown>, "workspace">) {
    this.readable = [job.workspace.folder, ...job.workspace.readOnly].map((folder) => realPath(resolve(folder)));
    this.writable = job.workspace.writable === true ? realPath(resolve(job.workspace.folder)) : null;
  }

  run(name: string, input: unknown): ToolOutcome {
    try {
      switch (name) {
        case "Read": return this.read(parse(ReadInput, input));
        case "Glob": return text(this.glob(parse(GlobInput, input)));
        case "Grep": return text(this.grep(parse(GrepInput, input)));
        case "Edit": return text(this.edit(parse(EditInput, input)));
        case "Write": return text(this.write(parse(WriteInput, input)));
        default: return { content: `There is no tool named ${name}.`, isError: true };
      }
    } catch (error) {
      if (error instanceof ToolError) return { content: error.message, isError: true };
      return { content: `${name} failed: ${(error as Error).message}`, isError: true };
    }
  }

  private resolveReadable(path: string): string {
    const full = realPath(resolve(this.job.workspace.folder, path));
    if (!this.readable.some((root) => isInside(root, full))) throw new ToolError(`${path} is outside the folders this job may read.`);
    return full;
  }

  private resolveWritable(path: string): string {
    const full = realPath(resolve(this.job.workspace.folder, path));
    if (this.writable === null) throw new ToolError("This job may not change files.");
    if (!isInside(this.writable, full)) throw new ToolError(`${path} is outside the working folder, the only folder this job may change.`);
    if (inGitFolder(this.writable, full)) throw new ToolError(`${path} is git's own data, which no job may change.`);
    if (existsSync(full) && lstatSync(full).isSymbolicLink()) throw new ToolError(`${path} is a link; change the file it leads to instead.`);
    return full;
  }

  private read(input: z.infer<typeof ReadInput>): ToolOutcome {
    const path = this.resolveReadable(input.file_path);
    const stats = statOf(path);
    if (stats.isDirectory()) throw new ToolError(`${input.file_path} is a folder; use Glob to list it.`);
    const imageType = imageTypes[extname(path).toLowerCase()];
    if (imageType !== undefined) {
      if (stats.size > 5 * 1024 * 1024) throw new ToolError(`${input.file_path} is larger than 5 MB.`);
      return { content: [{ type: "image", source: { type: "base64", media_type: imageType, data: readFileSync(path).toString("base64") } }], isError: false };
    }
    if (stats.size > fileSizeLimit * 4) throw new ToolError(`${input.file_path} is larger than ${fileSizeLimit * 4} bytes; use Grep to find what you need.`);
    const lines = readFileSync(path, "utf8").split(/\r?\n/);
    const start = (input.offset ?? 1) - 1;
    const shown = lines.slice(start, start + (input.limit ?? readLimit));
    if (shown.length === 0) return text(`${input.file_path} has ${lines.length} lines; nothing at offset ${start + 1}.`);
    const body = shown.map((line, index) => `${String(start + index + 1).padStart(6)}\t${line.length > lineLimit ? `${line.slice(0, lineLimit)}…` : line}`).join("\n");
    const more = start + shown.length < lines.length ? `\n(${lines.length - start - shown.length} more lines; read on with offset ${start + shown.length + 1})` : "";
    return text(body + more);
  }

  /** The files under `path` that match `pattern`, each checked by its real path: a pattern or a link cannot lead out of the job's folders. */
  private files(input: { path?: string | undefined; pattern?: string | undefined }): { root: string; files: string[] } {
    const root = this.resolveReadable(input.path ?? ".");
    const stats = statOf(root);
    if (stats.isFile()) return { root: dirname(root), files: [root] };
    const pattern = input.pattern ?? "**/*";
    if (isAbsolute(pattern) || /^[A-Za-z]:/.test(pattern) || pattern.split(/[\\/]/).includes("..")) {
      throw new ToolError("A pattern is relative to path and has no .. part; give the folder as path instead.");
    }
    const files: string[] = [];
    for (const entry of globSync(pattern, { cwd: root, exclude: (name) => name === ".git" || name === "node_modules" })) {
      if (files.length >= walkLimit) break;
      const file = resolve(root, entry);
      let real: string;
      try {
        if (!statSync(file).isFile()) continue;
        real = realpathSync(file);
      } catch {
        continue;
      }
      if (this.readable.some((folder) => isInside(folder, real))) files.push(file);
    }
    return { root, files: files.sort() };
  }

  private glob(input: z.infer<typeof GlobInput>): string {
    const { files } = this.files(input);
    if (files.length === 0) return "No files match.";
    const shown = files.slice(0, matchLimit).join("\n");
    return files.length > matchLimit ? `${shown}\n(${files.length - matchLimit} more files; narrow the pattern)` : shown;
  }

  private grep(input: z.infer<typeof GrepInput>): string {
    let expression: RegExp;
    try {
      expression = new RegExp(input.pattern, input.case_insensitive === true ? "i" : "");
    } catch (error) {
      throw new ToolError(`The pattern is not a valid regular expression: ${(error as Error).message}`);
    }
    const { files } = this.files({ path: input.path, pattern: input.glob === undefined ? undefined : (input.glob.includes("/") ? input.glob : `**/${input.glob}`) });
    const content = input.output_mode === "content";
    const found: string[] = [];
    for (const file of files) {
      if (found.length >= matchLimit) break;
      if (statSync(file).size > fileSizeLimit) continue;
      const lines = readFileSync(file, "utf8").split(/\r?\n/).map((line) => (line.length > grepLineLimit ? line.slice(0, grepLineLimit) : line));
      if (!content) {
        if (lines.some((line) => expression.test(line))) found.push(file);
        continue;
      }
      lines.forEach((line, index) => {
        if (found.length < matchLimit && expression.test(line)) found.push(`${file}:${index + 1}:${line.length > lineLimit ? `${line.slice(0, lineLimit)}…` : line}`);
      });
    }
    if (found.length === 0) return "No matches.";
    return found.length >= matchLimit ? `${found.join("\n")}\n(stopped at ${matchLimit} matches; narrow the search)` : found.join("\n");
  }

  private edit(input: z.infer<typeof EditInput>): string {
    const path = this.resolveWritable(input.file_path);
    if (!existsSync(path)) throw new ToolError(`${input.file_path} does not exist; use Write to create it.`);
    const before = readFileSync(path, "utf8");
    // Read does not show carriage returns, so in a file with Windows line endings the strings get them here.
    const ending = (value: string) => (before.includes("\r\n") ? value.replace(/\r?\n/g, "\r\n") : value);
    const [oldString, newString] = [ending(input.old_string), ending(input.new_string)];
    const count = before.split(oldString).length - 1;
    if (count === 0) throw new ToolError(`old_string does not occur in ${input.file_path}.`);
    if (count > 1 && input.replace_all !== true) throw new ToolError(`old_string occurs ${count} times in ${input.file_path}; give more context or set replace_all.`);
    const after = input.replace_all === true ? before.split(oldString).join(newString) : before.replace(oldString, () => newString);
    writeFileSync(path, after);
    this.changed = true;
    return `Edited ${input.file_path} (${input.replace_all === true ? count : 1} replacement${count > 1 && input.replace_all === true ? "s" : ""}).`;
  }

  private write(input: z.infer<typeof WriteInput>): string {
    const path = this.resolveWritable(input.file_path);
    if (existsSync(path) && statSync(path).isDirectory()) throw new ToolError(`${input.file_path} is a folder.`);
    mkdirSync(dirname(path), { recursive: true });
    const windows = existsSync(path) && readFileSync(path, "utf8").includes("\r\n");
    writeFileSync(path, windows ? input.content.replace(/\r?\n/g, "\r\n") : input.content);
    this.changed = true;
    return `Wrote ${input.file_path}.`;
  }
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ToolError(`The input is not valid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

function statOf(path: string) {
  try {
    return statSync(path);
  } catch {
    throw new ToolError(`${path} does not exist.`);
  }
}

function text(value: string): ToolOutcome {
  return { content: value, isError: false };
}
