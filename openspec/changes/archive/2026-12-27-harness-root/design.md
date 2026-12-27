# Design

## Decisions

- **`repositoryRoot` keeps its meaning for the project.** Most of its readers mean the project, and records, prompts and open pull requests use it. Only readers of the harness's own files will change.
- **The harness's root is where its code lies, not a setting.** The program always knows its own folder, so nobody can set it wrong. What will become a choice is the project's folder.
- **A constant, which the paths carry.** Code that has the workflow's paths takes `harnessRoot` from them. A test that stages the harness's files in a scratch folder gives `workflowPaths` that folder; no other caller names one, so none can forget it.
- **No reader changes here.** Changes in work elsewhere can use the root at once, and this one cannot break the running loop.

## What proves it

Fixture tests prove both roots and the loop's reach. No live run is involved, and the canonical executable is not touched.
