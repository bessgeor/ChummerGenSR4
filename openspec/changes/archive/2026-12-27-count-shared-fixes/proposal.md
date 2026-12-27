# Count a difference as solved when another fix solved it

## Why

Triage often splits one cause over several clusters, and each gets a repair of its own. When the first repair is promoted, the others change the same file, so they end `rejected` at stage `apply`, although their differences are gone. The thread then reports findings that are not there, and the records of correct patches say "rejected", which our evals learn from.

## What Changes

- Before a cluster is widened, the workflow looks at what the accepted build showed when it was last captured. When every capture of the cluster is within the threshold there, the cluster is solved by the fix promoted last. It ends `covered`: nothing is built or captured for it, and it is no rejection.
- It ends `fixed` when that fix was merged, `merge_failed` when not, and names it.
- Its repair record gets no widening label: its patch was not judged.
- The dashboard counts such a fix once.

## Capabilities

### New Capabilities

### Modified Capabilities

- `deterministic-widening`: a cluster an earlier fix solved is covered.
- `self-fixing-loop`: how a covered cluster ends.
- `loop-dashboard`: a fix is counted once.

## Impact

- `workflow/src/widening/`, `workflow/src/loop/`, `workflow/src/dashboard/`.
