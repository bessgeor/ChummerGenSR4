# Design

## Decisions

- **By folder, the longest entry decides.** A new file in a known folder needs no entry. `openspec/` holds specs of both, so an entry may take a folder out of a larger one. `workflow/` and `parity/` have no entry of their own: a new folder there has to be placed by a person.
- **A data file and a small reader, not git's attributes or a CODEOWNERS file.** Both let the last matching line win and neither tells when no line or two lines match, which is the point of the list. As plain paths, the list can be handed to a tool that filters a repository's history.
- **It is tested with the CI planner's tests**, which run for every pull request in seconds. The workflow's tests run only for what they reach.
- **The records of the changes that moved the app's code into `Core/` are the project's.** They quote lines of it. The other records are about the harness.
- **`README.md` is the project's and `AGENTS.md` the harness's**, by what most of each is about. Whoever separates the repositories writes the missing one.

## What proves it

The tests check the list against the repository's files and the rules on made-up ones. No live run is involved, and the canonical executable is not touched.
