import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readDocument } from "./steps/read-document.js";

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
  /** The file name of the app's executable, the original's and every build's. */
  executable: name,
  /** The folder that holds the original app, which is never changed. */
  originalFolder: folder,
  /** The folders the app is compiled from. A fix may change files under them and nowhere else. */
  compiledFolders: z.array(name).min(1),
  /** The folders an app is run with besides: no build input, staged with each app. */
  inputFolders: z.array(folder),
  /** The file the app's English texts are read from. */
  languageFile: folder,
  /** The folder for the program's state on a machine, in the user's local application data. */
  localDataFolder: name,
  /** Types of the app whose use opens a window outside the forms under test. */
  outsideWindows: z.array(name),
});
export type Adapter = z.infer<typeof AdapterSchema>;

export const adapterPath = fileURLToPath(new URL("../adapter.json", import.meta.url));

/** Reads an adapter; one that cannot be read or does not match its schema is a setup error. */
export function readAdapter(path: string): Adapter {
  return readDocument(path, AdapterSchema);
}

/** The adapter of the repository this program lies in. */
export const adapter: Adapter = readAdapter(adapterPath);
