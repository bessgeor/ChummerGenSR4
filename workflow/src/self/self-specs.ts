import type { Reach } from "./self-scope.js";

/** The name of the OpenSpec change of a repair, a proposal or an ability: what it does, and the end of its ID, which no other has. */
export function recordName(reach: Reach, id: string, title: string): string {
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return [reach, slug(slug(title).slice(0, 40)), slug(id.slice(-8))].filter((part) => part !== "").join("-");
}

/** Where an open change is. */
export const recordFolder = (name: string) => `openspec/changes/${name}`;

/** The change a job writes the text for the specs into, and whether there has to be some. */
export type SpecsTask = { readonly name: string; readonly isRequired: boolean };

/** What a job is told about that text. */
export const specRules = ({ name, isRequired }: SpecsTask): string[] => [
  `- ${isRequired ? "It says" : "When it changes what a requirement in openspec/specs/ says, it says"} what the program now does as text for the specs, in new files`,
  `  ${recordFolder(name)}/specs/<capability>/spec.md. <capability> is the folder in openspec/specs/ that fits, or a new name.`,
  "  Under `## ADDED Requirements` stands `### Requirement: <name>`, a text with SHALL that says how the program behaves and how it",
  "  fails, and at least one `#### Scenario: <name>` with the lines `- **WHEN** ...` and `- **THEN** ...`. A requirement that is there",
  "  and changes stands whole, as it then is, under `## MODIFIED Requirements` with the name it has. Read the spec first.",
  "  The program checks it with OpenSpec and writes the rest of that change itself. Nothing else in openspec/ may change.",
];
