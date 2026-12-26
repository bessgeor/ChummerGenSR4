# Keep what a goal's jobs saw

## Why

The jobs of a goal (plan, challenge, change, review, audit) are recorded and labelled, but not what they were asked: a record holds only a hash of the prompt. So no finished step can become a test case for their prompts, whatever that evaluation will look like, and every step taken before then is lost for it. A step that ended because the desktop failed is also labelled like one whose change was bad, and makes the next task smaller.

## What Changes

- Each job of a goal leaves its input in the thread's folder, and its prompt is made from that input alone.
- A step's label and its history entry say when its captures failed to run; such a step does not change the size of the next task.

This touches the tooling only. Fixture tests show it; no prompt changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: jobs keep their input, and steps ended by the desktop are told apart.

## Impact

- `workflow/src/goal/`, the `goal` label in `workflow/src/evals/eval-record.ts`.
