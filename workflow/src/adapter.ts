import { join } from "node:path";
import { z } from "zod";
import { ScenarioActionSchema } from "./discovery/registry-document.js";
import { readAtStart } from "./host/setup-exit.js";
import { projectRoot } from "./project-root.js";
import { readDocument } from "./steps/read-document.js";

/** One line of a prompt. */
const text = z.string().regex(/^\S(?:[^\r\n]*\S)?$/);
const name = z.string().regex(/^[\w.-]+$/);
/** A folder of the repository, with / between its parts and none at its ends. */
const folder = z.string().regex(/^(?!\.{1,2}(?:\/|$))[\w.-]+(?:\/(?!\.{1,2}(?:\/|$))[\w.-]+)*$/);

/**
 * What is true of the one repository the program works on, `workflow/adapter.json`: the names
 * and places that the program must not know by heart. A person writes it. Like a goal, it lies
 * outside everything the loop may change, since several of its values decide what is compared.
 */
export const AdapterSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** How the program names itself to other tools. */
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** What prompts say about the app. A person words it; nothing here may hint at what the loop has to find out. */
  app: z.strictObject({
    /** The app's name, as its executable and its window call it. */
    name: text,
    /** The name people call it by. */
    shortName: text,
    /** What kind of program it is, to follow "<name> is". */
    kind: text,
    /** One sentence on the app and its source folders, for a job that changes the source toward a goal. */
    about: text,
    /** What the folders it is run with hold, to follow "<folders> its". */
    inputs: text,
    /** What the reader of a fixture file's facts gives for each file, to follow "what it says:". */
    fileFacts: text,
  }),
  /** The file name of the app's executable, the original's and every build's. */
  executable: name,
  /** The folder that holds the original app, which is never changed. */
  originalFolder: folder,
  /** The SHA-256 of the original's executable. */
  originalSha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** The files and folders beside the original's executable that an app reads: a run gives both apps copies. */
  supportFiles: z.array(name.regex(/[^.]/)).min(1),
  /**
   * The registry key under the current user that holds the app's own options, which decide what it
   * draws, and how the names of the values there start that are no options.
   */
  registryOptions: z.strictObject({
    key: z.string().regex(/^[\w. -]+(?:\\[\w. -]+)*$/),
    ignored: z.array(name),
  }),
  /** The folders the app is compiled from. A fix may change files under them and nowhere else. */
  compiledFolders: z.array(name).min(1),
  /** The project file of the app's class library, whose folder is one of the compiled folders. */
  libraryProject: folder,
  /** The folders an app is run with besides: no build input, staged with each app. */
  inputFolders: z.array(folder),
  /** The file the app's English texts are read from. */
  languageFile: folder,
  /** The folder for the program's state on a machine, in the user's local application data. */
  localDataFolder: name,
  /** Types of the app whose use opens a window outside the forms under test. */
  outsideWindows: z.array(name),
  /** The form a fixture file opens in, by the mode it was saved in. */
  forms: z.strictObject({ build: name, career: name }),
  /** How the app's code reads a text of the language file by its key: `[<receiver>.]<method>("<key>")`. */
  languageCall: z.strictObject({ receiver: z.string().regex(/^\w+(?:\.\w+)*$/), method: z.string().regex(/^\w+$/) }),
  /**
   * The scenario that proves a changed app saves every fixture file as the original does: case
   * file actions that change the file, save it and open it again, and end with a capture.
   */
  saveProof: z.strictObject({
    scenario: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    actions: z
      .array(ScenarioActionSchema)
      .refine((actions) => actions.at(-1)?.type === "capture", "the last action is a capture")
      .refine(
        (actions) => actions.some((action) => action.type === "saveReload"),
        "one action saves the file and opens it again",
      ),
  }),
});
export type Adapter = z.infer<typeof AdapterSchema>;

export const adapterPath = join(projectRoot, "workflow", "adapter.json");

/** Reads an adapter; one that cannot be read or does not match its schema is a setup error. */
export function readAdapter(path: string): Adapter {
  return readDocument(path, AdapterSchema);
}

/** The adapter of the project the program works on. */
export const adapter: Adapter = readAtStart(() => readAdapter(adapterPath));
