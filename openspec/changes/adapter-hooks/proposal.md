# Take the app's forms, message texts and save proof from the adapter

## Why

After its names and its description, four things of Chummer are left in the workflow's code: the form each kind of character file opens in, the call its code reads a language string with, the scenario that proves saving stays the same, and the reader of what a character file says.

## What Changes

- The adapter holds the form of each mode, the call that reads a language string, and the save proof's scenario. The code that knew them takes them from it.
- The reader of a character file's facts moves from `discovery/` to `workflow/src/app/`, the folder for code that only this app needs. The loop may still repair it, as before.
- The discovery prompts take the words about the forms and the facts from the adapter, with the same text as before, letter for letter. No prompt version changes.

This touches only the workflow's tooling and changes no behaviour. Tests compare the values and the sentences with what they were; no live run is needed, since the program does the same with the same values.

## Capabilities

### New Capabilities

### Modified Capabilities

- `repository-adapter`: it holds the app's forms, its language call and the save proof's scenario, and names the place of the app's own code.

## Impact

- `workflow/adapter.json`, `workflow/src/adapter.ts`, `workflow/src/app-text.ts`, `workflow/src/app/character-facts.ts`, `discovery/targets.ts`, `discovery/prompts.ts`, `goal/save-proof.ts`, `inventory/call-graph.ts`, `repair/plan-prompt.ts` and `self/self-scope.ts`.
