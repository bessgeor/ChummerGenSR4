# Design

## Decisions

- **One guard, always.** Every table has a number that a careless change would spoil, if only the share of rows where work went wrong. Letting a finding go without one would make leaving it out the easy answer.
- **The guard is worked out like the measure,** from the same rows and with the same checks, so it needs no new data and no model judges it.
- **The limit must hold today and lie near today:** at most 20 points from a share, at most half of a mean. A looser limit would let real harm pass; a tighter one is the finding's own choice, with room for chance. A limit that no value can break is refused, too.
- **The guard may not be the measure itself,** however its limit is set.
- **A broken guard is "not reached",** not a state of its own, so a merged tool that did harm gets its second try by the rule that exists, and that try reads what got worse.
- **A mean that can no longer be worked out counts as broken.** A change that removes the number must not pass for one that kept it. A share of a field that no later row has is 0%, because fields such as a failure are absent when all is well.
- **What this cannot see:** harm that no field of the table shows, and whether the guard is the one that matters most. The finding says why it chose it, for a person to read.
