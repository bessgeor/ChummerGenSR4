# Design

- **The block decides, the loop does.** `develop-review.ts` holds the rounds, the refusals, the feedback and what follows. A loop gives it a bench: how a job of the developer and one of the reviewer runs, with the loop's prompts, agents, worktree, records and limits.
- **Six rules instead of flags about the loop:** the most rounds, the most refusals, what follows the last refusal, a failed review, a failed round and a declined revision. They are exactly the deliberate differences.
- **One step at a time.** The goal stage saves its state between two jobs, so the block returns what is due next and does not run on. `runRounds` runs all rounds in one go for the repair tries, which do not save between jobs yet.
- **In `workflow/src/repair/`.** The self-repair's prompts print the list of folders that it may propose to change. A folder of its own would be out of its reach or would change those prompts.
- **Accidental differences stay as they are** in this change, for example that the reviewer of a repair never sees why the developer kept a part. Each one's fix changes behaviour and gets a change of its own.
- **The self-repair comes next.** It keeps several findings open at once, which the block does not do yet.
