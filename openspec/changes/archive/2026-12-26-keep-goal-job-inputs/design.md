# Design

## Decisions

- **One place makes the prompts.** `goalPrompt` takes the kept question, the context files and the folders; the running job uses it too, so the two cannot drift apart. The kept file holds the hash of the prompt with fixed folder names, by which a later change of the prompt's code shows.
- **The source is a commit, not a copy.** A step's branch is kept, also after a rejection, and holds every round.
- **Written before the job starts**, so that a job that fails or is stopped has its input too.
- **In the thread's folder**, not in the store: the context lists every forbidden use and is large.

## Risks

- A developer's job may read folders of capture runs named in its feedback. Those are not copied; its input names them.
- Steps finished before this change have no input.
