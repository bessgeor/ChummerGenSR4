# Design

## Decisions

- **Open until a later step fails.** A round passes the rules, the generated code, the review, the checks and its use in the real app in this order. A round that ends at one step passed those before it and says nothing about those after it, so what they left open stays.
- **What the pull request asks is always told.** No program can tell whether it was answered.
- **Two of a step that checks several things.** Its checks and its use in the app stop at the first thing that fails, so the point before the last stays, too.
- **Kept for the next revision.** What a revision left open and its last trial are in `out/self/abilities.json`; the job that goes on from its work gets them apart from what the pull request asks.
- **The program counts.** The size comes from the same function as the limit. The limits stay as they are.
- **Evidence is an answer.** Some failures show only in CI, and only a pushed commit runs there. A revision that may only be pushed with a repair would have to guess. The test may not ask for less, four revisions in a row for CI alone stay the most, and somebody else still merges.

## Risks

- Prompts get longer, by a few thousand characters at most in the usual case.
