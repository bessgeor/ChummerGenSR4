# Design

## Decisions

- **No text for the specs.** A repair makes the code do what the specs already say, so the change is marked `skip_specs: true`. A cause in the code that judges the loop gets a proposal, and proposals and abilities come with the next change.
- **The CLI works in a scratch folder.** The loop's checkout stays as it is, as with fix changes, whose steps (`archiveStaged`) this shares.
- **Written after the review and the checks**, so it says what happened. The rules and the size limit of a repair look at the code before that and don't count it.
- **It adds files only**, so it conflicts with no other pull request.
- **A job's text is quoted**, as in the pull request, and left out whole when it names something of the machine.
- **The name is the title's words and the end of the repair's ID.** The CLI takes only lower case, digits and hyphens.

## Risks

- A cause that quotes a line of the app would fail CI's job `lines`. The repair then stays an open pull request, and nothing is merged.
