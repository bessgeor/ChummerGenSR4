# Tooling debt of a retro becomes a pull request

Origin: explicit

## Why

A retro names tools, checks and information the harness lacks, and until now that only lay in a file on the PC. A person decides about tooling debt, so it has to reach them as something they can answer.

## What Changes

- The supervised loop opens a pull request of the tooling debt a retro found, at most three at a time. The loop can't merge it.
- It adds one open OpenSpec change for each item, with a proposal and no specs yet. Merging approves, closing refuses.
- The next retro of the same kind is told what was approved and refused, and why.
- The dashboard links the pull request.

## Impact

Only the harness: `workflow/src/retro/`, two places of the loop driver, and the dashboard's tab. The app and its tooling stay as they are. Tests with a real git repository and a GitHub that answers from memory show that it works; the first pull request on GitHub is a live check.
