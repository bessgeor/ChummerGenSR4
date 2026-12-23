# Design

## Decisions

- **States, not merges.** The loop's branch says after each merged tuning what the ledger, the configurations and the certificates should be. What the default branch lacks of that becomes the pull request, as with the cases. Replaying the merge itself conflicts as soon as both sides added to the ledger, and one such tuning would then hold back every later one.
- **The ledger always goes through, the configuration only when it holds together.** A trial used up test items whatever became of it. A configuration without its measurement, closed by a person, rolled back since or made on an older state than the default branch's stays out, and the pull request says so.
- **A refusal holds until it is undone.** Each pull request names what it brings: a configuration that came into use, or a rollback. What a closed one brought stays out, whichever later tuning carries it, and so does every configuration that rests on it, as it was measured against it. Reopening the pull request, or rolling the configuration back in the loop's folder, lifts it.
- **The judge stays out of reach.** Only the ledger, the active configurations and the certificates are read from the loop's branch, so no tuning can bring in scoring, the goal's percentages, the datasets' rules, CI, or the check itself.
- **Evidence is checked twice**, by the loop before it pushes and by CI on the pull request. The files must show a better development run, a test run that was not worse, the ledger's entry for that run and a certificate for that prompt. They show what was recorded; the runs themselves stay on the machine.
- **A last publication.** Tuning runs after the thread's publication, so a loop that ends after a tuning publishes once more.
- **One way to commit and update a branch.** The cases' code for it moved to `own-branch.ts` and serves both.

## Risks

- A tuning that only CI refuses holds its own ledger entry back until the next tuning carries it.
- A certificate renewed by `eval certify` alone stays local.
- A closed pull request keeps a configuration out of the repository, but the loop goes on using it in its folder until somebody runs `tune rollback` there.
- The test items are few. "Not worse" on few items is weak evidence, so the pull request states the number of pairs and the interval.

## What tests prove

Tests run a real cycle over stand-in agents. A tuning by real models, published by a live loop, is not proven.
