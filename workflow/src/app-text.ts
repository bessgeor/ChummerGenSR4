import { adapter } from "./adapter.js";

/** What prompts say about the app, from the adapter. */
export const app = adapter.app;

/** The sentence that says what the app is. */
export const appIs = `${app.name} is ${app.kind}.`;

/** The folders an app is run with besides its source, as prompts name them. */
export const inputFoldersText = adapter.inputFolders.map((folder) => `${folder}/`).join(" and ");

/** Those folders with what they hold. */
export const inputsPhrase = `${inputFoldersText} its ${app.inputs}`;

/** The form the app opens a fixture file in, by the mode the file was saved in. */
export const formsPhrase =
  `build mode in ${adapter.forms.build}, career mode in ${adapter.forms.career}`;

/** A phrase as the end of one prompt line and the start of the next, which takes its last `words` words. */
export function breakBefore(phrase: string, words: number): readonly [string, string] {
  const parts = phrase.split(" ");
  return [parts.slice(0, -words).join(" "), parts.slice(-words).join(" ")];
}
