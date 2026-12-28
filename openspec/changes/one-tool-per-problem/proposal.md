# Build one tool for findings that name the same problem

Origin: explicit

## Why

Retros of different kinds of work see the same problem from different sides. After the first nine, the five findings open for the loop named only two problems. The loop takes findings one by one, so after a closed pull request it would build the same tool again for each of them.

## What Changes

- The plan of a tool is shown the other open findings about work for the same goal and names those that its change answers, too.
- Those findings wait for that tool. Each is still held against its own measure after the merge.
- The developer, the reviewer and the pull request see the findings that were joined.
- A finding that was only joined to others so far still gets one tool of its own.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: a tool may answer several findings.

## Impact

- `workflow/src/retro/due-tool.ts` and the tool files of `workflow/src/self/`. The prompts of a tool are `tool-v4`.
- `out/self/tools.json` gets an optional field. A program from before this change refuses a file that holds it, so the loop, its supervisor and the dashboard load this together.
- `AGENTS.md`.
