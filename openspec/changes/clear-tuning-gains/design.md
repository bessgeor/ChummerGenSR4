# Design

## Decisions

- **One standard error, not a 95% interval.** The interval would refuse most real gains at this size. Simulated chance to go live, by the true change:

  | Rule | -10 points | none | +10 | +20 |
  | --- | --- | --- | --- | --- |
  | not fallen, 12 items | 11% | 30% | 56% | 79% |
  | above its error, 12 items | 1% | 7% | 21% | 44% |
  | above its error, 24 items | 1% | 7% | 30% | 66% |

- **24 items.** It wins back part of what the stricter rule loses, for about twice the model time of a tuning (24 to 32 model minutes for `scenario` with 12).
- **12 for `rank`.** Its tunings took 102 and 149 model minutes with at most 12.
- **`tune activate` by a person is unchanged.** They see the numbers and decide.
- **A tuning in progress** keeps its dataset, and its candidate meets the new rule.

## Risks

- Guidance that is as good and only faster is no longer activated by itself.
- The simulation assumes independent items. Items of one form are alike, so the real error is larger than the computed one.
