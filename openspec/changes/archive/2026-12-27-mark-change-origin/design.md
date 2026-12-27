# Design

## Decisions

- **Git reads the trailer.** `git log --format=%(trailers:key=Change-Origin,valueonly)` knows where a trailer block starts and accepts other trailers beside it. commitlint (MIT) was looked at: its `trailer-exists` checks one fixed text and not a choice of two, it reads no OpenSpec file, and it would add packages to a job that needs none.
- **The line is in `proposal.md`, not in `.openspec.yaml`.** OpenSpec 2.x refuses unknown keys there in strict mode.
- **Only what was made under the rule is checked.** A commit counts when its first parent holds `ci/change-origin.mjs`. So open pull requests stay green without a rewrite, until they merge `master`, and only for commits made after that.
- **A pull request's own commits.** Those of its base branch and of the default branch don't count, so neither a stacked branch nor a merge of `master` brings in somebody else's.
- **Merge commits need no line.** They decide nothing, and GitHub writes them.
- **A missing line on a branch of the harness (`loop-…`) is a warning.** A running harness is older than this rule until it is restarted, commits on the newest `master`, and would wait for a gate that cannot pass. An unknown value fails there, too. The harness's own tests hold it to the line. Turning the warning into a failure is a later change, once the running harness writes it.
- **The job runs with the label `skip-ci`, too.** A commit cannot get its line after the merge.
- **A proposal is read at the head of the pull request**, so a missing line can be added in a later commit. A commit without the trailer has to be amended.

## Evidence

- Tests with made-up repositories prove which commits and proposals are checked, and the tests of the harness's messages prove the trailer. Only CI on a real pull request proves the job, and only a running harness proves that its next pull request passes.
