# Design

- The exception goes as a whole, with its option, rather than being switched off.
- Every place of the harness that makes a published commit adds the trailer already. The merge commits it makes are left out of the check as before.
- Commits made on one from before the rule stay exempt, so old branches are not refused.
