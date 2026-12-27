# Take the app's description from the adapter

## Why

Eight prompts say in their own words what the app is: its name, what kind of program it is, where its source and its data lie. They are the second place, after the names of files and folders, where the workflow's code knows Chummer by heart.

## What Changes

- The adapter holds what prompts say about the app: its name, the name people call it by, what kind of program it is, one sentence about it and its source, and what the folders it is run with hold.
- The prompts for goals, repairs, diagnosis, discovery, tuning proposals, self repairs and abilities take these words from it.
- Every prompt has the same text as before, letter for letter, so no prompt version changes and every tuning and certificate stays valid.

This touches only the workflow's tooling. Tests compare the sentences with what they were; no live run is needed, since no job is asked anything new.

## Capabilities

### New Capabilities

### Modified Capabilities

- `repository-adapter`: it holds what prompts say about the app.

## Impact

- `workflow/adapter.json`, `workflow/src/adapter.ts`, the new `workflow/src/app-text.ts`, and the prompt files of `goal/`, `repair/`, `diagnosis/`, `discovery/`, `tuning/` and `self/`.
