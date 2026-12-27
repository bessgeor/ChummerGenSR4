# Design

## Decisions

- **The reach grows by one folder.** The owner approved this on December 27, 2026, without a size limit for it. Only new files of one change named `ability-…` or `proposal-…` are allowed. The specs, the settings and other changes stay out of reach.
- **Archived as a trial.** `openspec validate` accepts a modified requirement that the spec does not have; `openspec archive` refuses it. So the program archives the text on a copy of the specs it names, and tells the developer what the CLI says.
- **Before the review**, as compiling is, so that a refused text costs no review.
- **Open in the pull request.** Archiving edits the shared specs, and a proposal can wait for days. An open change only adds files, so it conflicts with nothing. Whoever merges archives.
- **An ability always has text for the specs, a proposal only when a requirement changes.** Without it the change is marked `skip_specs: true`, and the reviewer is asked whether that is right.
- **A revision writes the files anew**, except the text for the specs, which the developer keeps or changes.
- **The CLI that cannot run is the machine's fault, not the developer's.** Only a refusal goes back.

## Risks

- The prompts' versions change, so the runs counted for the next retro of these jobs start anew.
- The text costs the developer and the reviewer reading a spec, by a guess 5 to 10% more for an ability. The cost report will show it.
