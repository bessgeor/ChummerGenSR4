import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";
import { blockPlaces, pathBelow, type BlockPlace } from "./envelope.js";

const name = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
const places = z.array(z.enum(blockPlaces)).min(1);

/** A block that is a separate program, as the list of a pack or of the project names it. */
const ProgramBlockSchema = z.strictObject({
  name,
  /** What it does, in one line for people. */
  does: z.string().regex(/^\S(?:[^\r\n]*\S)?$/),
  places,
  /**
   * The program and its first arguments, started in the list's folder. `node` is the harness's
   * own; a program with a / lies below the list's folder; any other is looked up on the PATH.
   */
  command: z.array(z.string().min(1)).min(1),
  /** The files below the list's folder that the block consists of. */
  files: z.array(pathBelow).min(1),
  /** How long one run may take. */
  minutes: z.number().positive().max(24 * 60),
});

/** `blocks.json` of a pack or of the project. A person writes it, like the adapter. */
export const BlockListSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** The packs whose blocks the project takes; only the project's list names any. */
  packs: z.array(name).optional(),
  blocks: z.array(ProgramBlockSchema),
});

/** A block of the harness's own program. */
type CoreBlock = {
  readonly home: "core";
  readonly name: string;
  readonly places: readonly BlockPlace[];
  /** No pack and no project can put another in its place. */
  readonly isKept: boolean;
};

export type ProgramBlock = Readonly<z.infer<typeof ProgramBlockSchema>> & {
  readonly home: "pack" | "project";
  /** The folder of its list, which holds its files. */
  readonly folder: string;
};

export type Block = CoreBlock | ProgramBlock;

/** The core's list. The review is kept: nothing a project brings can stand in for it. */
export const coreBlocks: readonly CoreBlock[] = [
  { home: "core", name: "develop-review", places: ["build-task"], isKept: true },
];

export const packFolder = (harness: string, pack: string) =>
  join(harness, "workflow", "packs", pack);

/** Beside the adapter. */
export const projectBlocksFolder = (project: string) => join(project, "workflow", "blocks");

type BlockList = z.infer<typeof BlockListSchema>;

function programs(list: BlockList, home: ProgramBlock["home"], folder: string): ProgramBlock[] {
  const path = join(folder, "blocks.json");
  const seen = new Set<string>();
  return list.blocks.map((block) => {
    if (seen.has(block.name)) throw new SetupError(`${path} names '${block.name}' twice.`);
    seen.add(block.name);
    if (coreBlocks.some((own) => own.isKept && own.name === block.name))
      throw new SetupError(`${path} names '${block.name}', which only the harness itself has.`);
    const missing = block.files.filter((file) => !existsSync(join(folder, file)));
    if (missing.length > 0)
      throw new SetupError(`${path}: '${block.name}' has no ${missing.join(", ")} in ${folder}.`);
    return { ...block, home, folder };
  });
}

/**
 * The blocks a project can name: the core's, over them those of its packs, and over all its own.
 * A project without a list has the core's.
 */
export function readBlocks(harness: string, project: string): ReadonlyMap<string, Block> {
  const blocks = new Map<string, Block>(coreBlocks.map((block) => [block.name, block]));
  const folder = projectBlocksFolder(project);
  const path = join(folder, "blocks.json");
  if (!existsSync(path)) return blocks;
  const own = readDocument(path, BlockListSchema);
  for (const pack of new Set(own.packs ?? [])) {
    const from = packFolder(harness, pack);
    const listed = join(from, "blocks.json");
    if (!existsSync(listed))
      throw new SetupError(`${path} names the pack '${pack}', but there is no ${listed}.`);
    const list = readDocument(listed, BlockListSchema);
    if (list.packs !== undefined) throw new SetupError(`${listed} is a pack and names packs.`);
    for (const block of programs(list, "pack", from)) {
      if (blocks.get(block.name)?.home === "pack")
        throw new SetupError(`${path}: two of its packs have a block '${block.name}'.`);
      blocks.set(block.name, block);
    }
  }
  for (const block of programs(own, "project", folder)) blocks.set(block.name, block);
  return blocks;
}

/** The block of this name for a place; one that is unknown or for other places is a setup error. */
export function blockFor(
  blocks: ReadonlyMap<string, Block>,
  wanted: string,
  place: BlockPlace,
): Block {
  const block = blocks.get(wanted);
  if (block === undefined) {
    const known = [...blocks.keys()].join(", ");
    throw new SetupError(`No block is named '${wanted}'; there are ${known}.`);
  }
  if (!block.places.includes(place)) {
    const own = block.places.join(", ");
    throw new SetupError(`'${wanted}' is a block for ${own}, not for ${place}.`);
  }
  return block;
}

/** The one block that a pack or the project lists for a place; none or several is a setup error. */
export function onlyBlockFor(
  blocks: ReadonlyMap<string, Block>,
  place: BlockPlace,
): ProgramBlock {
  const found = [...blocks.values()].filter((block): block is ProgramBlock =>
    block.home !== "core" && block.places.includes(place));
  if (found.length === 1) return found[0]!;
  const names = found.map(({ name: own }) => own).join(", ");
  throw new SetupError(
    found.length === 0
      ? `The project lists no block for ${place} in workflow/blocks/blocks.json.`
      : `The project has several blocks for ${place}: ${names}.`,
  );
}

/** Whether a block judges work: every one does that is for more than reading fixture files. */
export const isJudging = (block: Block) => block.places.some((place) => place !== "read-fixtures");

/**
 * The files of the project's own blocks, as paths in its folder. A file that a judging block also
 * uses judges.
 */
export function projectBlockFiles(harness: string, project: string) {
  const own = [...readBlocks(harness, project).values()].filter(
    (block): block is ProgramBlock => block.home === "project",
  );
  const filesOf = (blocks: readonly ProgramBlock[]) =>
    new Set(blocks.flatMap(({ files }) => files.map((file) => `workflow/blocks/${file}`)));
  const judging = filesOf(own.filter(isJudging));
  return { judging: [...judging], others: [...filesOf(own)].filter((file) => !judging.has(file)) };
}
