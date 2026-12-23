# Design

## Decisions

- **A supervisor process.** The loop runs as a child. A crash leaves the supervisor alive, the databases are closed while it works, and the next child loads the merged code. The supervisor itself keeps the code it started with.
- **A list of what may change, not of what may not.** A new folder is out of reach until a person adds it. Within the folders a second list excludes files that judge, such as the proof of a discovered case, or that give model jobs tools or secrets.
- **The capture tool is out of reach too.** Six of the eleven December repairs were in it and two more in the checks. It decides what counts as the same screen, so a wrong repair there could hide differences. Three of the eleven (84, 98, 99) lay within reach.
- **A new test that fails before.** It must compile against the old source, so a missing import cannot pass for the failure. Existing tests cannot change, since they judge the repair; CI runs all of them.
- **Review before the checks run.** The checks run the change on the person's machine, so a reviewer reads it first. They get no keys. The jobs have file tools only.
- **"Not the code" ends it.** A spent credit, a sign-in or a full disk needs a person. The plan says so before anything is written.
- **Limits.** A failure is looked at once, and once more when a merged repair did not end it; at most three repairs in a day. A usage limit counts against nothing.
- **The checkout is updated by a merge that git may refuse.** Uncommitted edits are never overwritten. The three case files are set aside and put back, as `AGENTS.md` told people to do. A change of the packages is left to a person: `npm ci` cannot replace files the program uses.

## Risks

- Code within reach is used by code that judges, so a repair can weaken a check indirectly. Only the reviewer guards against that, and the pull request shows the change.
- A resumed loop reads data of the older code. The reviewer is asked about it; nothing proves it.
- A failure that ends a thread without stopping the loop is not repaired.
