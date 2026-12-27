import { join } from "node:path";
import { z } from "zod";
import { onlyBlockFor, readBlocks } from "../blocks/block-lists.js";
import { runBlock } from "../blocks/run-block.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";

/** What a fixture file says, by the names the project's reader gives its facts. */
export const FixtureFactsSchema = z
  .record(z.string(), z.json())
  .refine((facts) => Object.keys(facts).length > 0, "a fixture file without a fact");
export type FixtureFacts = z.infer<typeof FixtureFactsSchema>;

export type FixtureFile = {
  /** The file to read. */
  readonly path: string;
  /** Where it was copied from, or `path`: the files it names lie beside the original. */
  readonly original: string;
};

/** Reads the facts of files, in their order. A file the reader cannot read is a setup error. */
export type FactsReader = (
  files: readonly FixtureFile[],
  signal?: AbortSignal,
) => Promise<readonly FixtureFacts[]>;

const OutputSchema = z.strictObject({ facts: z.array(FixtureFactsSchema) });

/** Reads facts with the one block that the project or its packs list for `read-fixtures`. */
export function blockFactsReader(harness: string, project: string): FactsReader {
  return async (files, signal) => {
    const block = onlyBlockFor(readBlocks(harness, project), "read-fixtures");
    const scratch = createScratchFolder("fixture-facts-");
    try {
      const answer = await runBlock(
        block,
        {
          place: "read-fixtures",
          folders: { project, work: project },
          input: { files: files.map(({ path, original }) => ({ path, original })) },
        },
        join(scratch.path, "run"),
        signal === undefined ? {} : { signal },
      );
      if (answer.outcome === "failed")
        throw new SetupError(answer.findings.map(({ says }) => says).join("\n"));
      const output = OutputSchema.safeParse(answer.output);
      if (!output.success)
        throw new SetupError(
          `The block '${block.name}' gave no facts: ${z.prettifyError(output.error)}`,
        );
      const { facts } = output.data;
      if (facts.length !== files.length)
        throw new SetupError(
          `The block '${block.name}' gave facts of ${facts.length} files, not of ${files.length}.`,
        );
      return facts;
    } finally {
      scratch.remove();
    }
  };
}
