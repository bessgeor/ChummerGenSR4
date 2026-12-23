# Design

## Decisions

- **`reached`, not `valid` or `yield`.** `yield` is what discovery is for, but measuring it takes the desktop for hours. `valid` is passed by an easy plan that proves nothing. `reached` passes an answer that is valid and does all that the proven plan did, or ranks a proven target first, and an abstention fails it.
- **Only records with gold count**, so that the threshold says how much can be measured: proven scenarios, and rankings of which a target was tried.
- **A lower rate to certify, 0.3.** A good plan can take another way than the one known plan and then fails `reached`, and 12 items give a wide interval. A candidate still has to beat the prompt in use on development and must not be worse on the test items.
- **The threshold sets the cost.** Discovery proves about 8 scenarios a thread. With 60 a tuning's 49 jobs at most stay below the jobs that made the records.
- **The newest 12 contexts of a partition.** Older ones were sealed for an application and a coverage that have changed since. The size bounds the cost.
- **Worn test items are left out**, counted as the holdout counts them: over the whole dataset, not for each item.
- **A dataset without an item in a partition ends its tuning.** Before, it was a setup error that stopped the loop, and each resume met it again.

## Risks

- `reached` knows only targets that were proven, so guidance for the hard ones is not measured. It also favours plans like the earlier ones.
- With 12 items chance can pass a useless candidate. It must not be worse on the test items, and its pull request shows the interval.

## What tests prove

Whole tunings run over stand-in agents. Whether real guidance improves discovery shows only on the loop.
