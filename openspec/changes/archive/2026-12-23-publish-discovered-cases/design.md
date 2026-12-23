# Design

## Decisions

- **The registry says what is new.** Each entry names the discovery that admitted it. An entry the default branch lacks is pending, so an interrupted or failed publication needs no state of its own.
- **One pull request per discovery, one at a time.** That is one change with one origin, small enough to read. A pull request that CI refused does not hold up the others, as cases do not build on each other; one whose CI has not ended does, and so does a fix's.
- **Cases are added to what the default branch has, not copied over it.** The registry is merged entry by entry with the rule of the discovery itself (`admit`). So another machine's cases stay, and a change of the default branch cannot conflict as text: the loop puts a commit on top of its branch and never force-pushes.
- **The commit is made without a checkout**, in an index of its own. The working tree keeps the files the next discovery needs.
- **Merge only what was discovered.** The loop keeps its last commit of each discovery under `refs/loop-cases/` and merges no branch that holds another, so a push by somebody else is seen. The registry here may change meanwhile, so it cannot say what the branch should hold. The pull request can change three files, and only by adding entries or replacing those of another source.
- **A person has the last word.** Cases whose pull request was closed, or that were removed after the merge, are not published again.
- **Private data is known by its shape:** absolute paths, e-mail addresses, links, keys, and typed values that name the machine or its user. The same check runs in CI over all committed cases. A private name in plain words would pass; the jobs that write cases see only the repository's own characters and source.
- **Attempts that admitted nothing** go with the next discovery that admitted something, so they never make a pull request of their own.

## Risks

- CI cannot run the cases, which need a desktop. Their proof is the discovery's own run in both apps; every later thread runs them again.
- A case proven on a source with a fix that is not merged yet is published too. Its proofs count only for that source, so no coverage is claimed for another.

## What tests prove

Tests prove the publication against a real git repository with a stand-in for GitHub. A pull request on GitHub is only proven by a live loop.
