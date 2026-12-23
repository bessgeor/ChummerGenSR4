# Proposal

## Why

The loop tunes one prompt by itself, `hypothesis`. While it widens its coverage it hardly runs hypotheses: nearly all its model jobs rank targets and plan scenarios, and those prompts can be tuned by hand only.

The automatic dataset also keeps every item it ever had. After three candidates saw its test items, every later candidate is refused, so the automatic tuning of any prompt stops for good.

## What Changes

- `tune auto` counts the records of all four evaluated job kinds and tunes the one with the most for its threshold: one tuning at a time.
- Rankings and scenarios are measured by `reached`, against what earlier runs proved. That needs no desktop, and an answer that aims lower fails.
- An automatic dataset holds the newest 12 contexts of each partition at most and leaves out test items that enough candidates saw.
- `--job <kind>` looks at one job kind. The profile can change or turn off each.

Area: tooling only (`workflow/`). Evidence: tests that run whole tunings of the scenario prompt with stand-in agents.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bounded-self-tuning`: which records make a tuning due, and what an automatic dataset holds.

## Impact

- More model use: a tuning costs at most 49 jobs, a scenario tuning comes after 60 proven scenarios.
