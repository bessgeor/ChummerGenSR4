# Design

## Context

George approves tooling debt before anything is built. On December 27 they decided on one OpenSpec log, in which a change says whether the harness or a person started it.

## Decisions

- **An open change per item, a pull request per retro.** The list of approved debt is then the list of open changes, and no second list has to be kept. One pull request per item would be up to four or five pull requests for one retro.
- **`skip_specs` until it is built.** A retro knows what is missing, not how it will behave. Validation passes without specs only with that setting, and whoever builds the item removes it.
- **A branch of its own prefix.** The loop's only merge refuses every branch that is not on its list, and `loop-debt/` isn't. `loop-proposal/` would run CI's check for changed code, which refuses files in `openspec/`.
- **The program writes all files.** The model only gave the texts of its findings. Folder names come from the title's letters and digits, the retro's id and a number.
- **Private texts stay.** Paths of the machine are cut out. An item that still holds something private, or a name of the machine or its user, is not published, and the pull request says how many were left out.
- **Three at a time.** After the first load about eight retros are due at once.
- **No job of its own.** It needs no model and only a few calls to GitHub, so the supervisor does it when it looks for work. A GitHub that fails is asked again the next time, and never holds up a retro.
- **What was approved is read from the default branch**, because a person may delete an item's folder before merging.

## Proof

Fixture tests prove the files, the branch, the limit, the decisions and the private texts. Only a live run proves the pull request on GitHub.
