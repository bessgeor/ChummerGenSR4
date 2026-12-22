# Proposal

## Why

The loop only makes the rebuilt app look like the released one. The goal behind it is another one: split the character model from XML and Windows Forms. Nothing in the loop knows that goal, measures it or works on it.

## What Changes

- `npm start -- --goal <name>` and `npm run loop -- --goal <name>` give a thread a goal from `workflow/goals/<name>.json`. `character-model` is the first: `Core/` becomes .NET Standard, and `Chummer.Character` with everything it depends on contains no XML code. New code should have files of at most 600 lines, lines of at most 100 characters and whole types instead of partial ones.
- A new tool, `Parity.ModelClosure`, measures the goal on the compiled code.
- A new stage, `goal`, runs once no difference is left to fix. Agents plan a step, challenge the plan, write it and review it. The loop builds it, measures it, runs the app's tests, compares the saved characters and then every screen, and accepts it like a fix.
- When the measure shows nothing left, an agent looks for what it cannot see before the goal counts as met.
- Every step is labelled and remembered. The size of the next task follows from how the last ones went, and `npm run eval -- goal` reports it.
- The loop goes on while its goal is not met, publishes accepted steps like fixes, and the dashboard shows the stage.

Area: tooling only (`parity/`, `workflow/`). This change does not touch the app. Evidence: unit tests, whole threads with stand-in agents, and the measure of the current source.

## Capabilities

### New Capabilities

- `goal-stage`: a goal, its measure and the steps toward it.

### Modified Capabilities

- `workflow-loop`: going on while the goal is not met, and publishing its steps.
- `parity-workflow`: the `goal` stage.
- `self-fixing-loop`: the goal in the outcome.
- `loop-dashboard`: the stage's box and stats.

## Impact

- Without `--goal` nothing changes.
- With it a thread takes hours longer: every step goes through the full comparison, and its jobs cost model time within the limits of the profile's `goal` section.
