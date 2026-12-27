# Describe the hover action

Origin: explicit

## Why

The harness built itself a `hover` action (#143), which shows tooltips in captures. The specs and `AGENTS.md` still say
that no action moves the pointer and that no case can show a tooltip.

## What Changes

- The capture spec describes `hover`, the coverage spec says when a tooltip counts, and `AGENTS.md` names the action.

## Impact

- Text only. The behaviour is the one merged with #143.
