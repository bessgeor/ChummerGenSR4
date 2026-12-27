# Build the tools a goal lacks as a part of it

Origin: explicit

## Why

Retros name what the harness lacks, and nothing acts on it. A list of items that a person approves one by one, apart from any goal, would put the work of judging them on the person and leave open what they are for. A tool belongs to the goal whose work showed that it is missing.

## What Changes

- Beside its threads the loop takes the first open finding of kind tooling debt about the work of a goal that is still worked on, and builds what it asks for as a part of that goal.
- It goes the way of the loop's other proposals: a plan that checks the finding first, a change with its test, the rules, a review and the checks. The result is a pull request that the loop never merges.
- After the merge, only later runs decide whether the finding's target is reached. If not, the loop tries once more and knows what was tried.
- The cost counts for the goal. `npm run retro -- findings` and the dashboard show what was built for each finding.

The reach of the loop's changes stays as it is. What a proposal may not touch, a tool may not either.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: findings of kind tooling debt are acted on.

## Impact

- New: `workflow/src/self/{build-tool,tool-history,tool-prompts,tool-publication}.ts`, `workflow/src/retro/due-tool.ts`, `workflow/src/loop-driver/host-tool.ts`, `workflow/tests/build-tool.test.ts`, and `out/self/tools.json` on the machine.
- `self-prompts.ts` can speak of a finding instead of a failure. The prompts after a failure stay the same.
- `AGENTS.md`.
