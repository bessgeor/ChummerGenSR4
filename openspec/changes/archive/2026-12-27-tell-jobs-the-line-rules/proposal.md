# Tell the jobs which lines are refused

## Why

The program refuses added lines by patterns: `import.meta`, `ModuleInitializer`, `#pragma` and others. The prompts spoke of them only in general, such as "no dynamic code", so a job learned the rule from the round it lost. A revision also may not weaken the change's own published tests. Its prompt mentioned that only for a test that fails in CI.

## What Changes

- The jobs that plan, write and review a change get examples of what is refused in TypeScript, in C#, and in the C# tests that show no window, and the list of modules a change may import.
- A revision is told that its own published tests count as existing ones.
- What is refused stays the same.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what the jobs are told of the rules.

## Impact

- `workflow/src/self/self-scope.ts`, `self-prompts.ts` (`self-v4`), `ability-prompts.ts` (`ability-v3`).
