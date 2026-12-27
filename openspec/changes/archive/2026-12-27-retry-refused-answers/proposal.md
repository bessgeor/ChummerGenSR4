# Ask again after a refused answer

## Why

A job on the Claude API may correct an answer that fails its checks, up to three answers. On the Claude Code CLI under the subscription it may not. There one wrong name in one answer fails the job, and with it the thread and the loop. The self repair could not tell why, because it cannot read the folder of the thread's discovery.

## What Changes

- A read-only job on the CLI is asked again with its refused answer and what was wrong, as often as on the API and within its time limit.
- The jobs of a self repair and of an ability can read the folder of the last thread's discovery.

This touches the tooling only.

## Capabilities

### New Capabilities

### Modified Capabilities

- `discrepancy-diagnosis`: a refused answer is asked for again on both Claude backends.
- `self-repair`: a repair can read the discovery of the thread that failed.

## Impact

- `workflow/src/agents/claude-adapter.ts`, `workflow/src/loop-driver/loop-main.ts`.
