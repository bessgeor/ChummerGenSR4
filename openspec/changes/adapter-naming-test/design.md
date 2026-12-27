# Design

## Decisions

- **The names come from the adapter.** The test builds its patterns from the adapter's values, so another repository's adapter brings its own. Two things are written in the test: that the app's forms start with `frm`, and the terms of its game.
- **A folder counts as a path or a whole text.** `Core` is also a plain word, so `Core/` and `"Core"` count and "the core of the difference" does not.
- **Comments count.** A comment that names the app describes code as if it were made for it.
- **What the test leaves out.** `character`, `build` and `career` are part of the case files' contract, of recorded runs and of the prompts, so they stay until the goal shape or another proof changes those. The goals name the app by design. The capture tools have their own change.
- **The test cannot be adjusted by what it judges.** An ability of the loop may adjust existing tests, except those that guard it. This one and the adapter's join that exception.

- **Scanning a file is not testing it.** CI runs everything when a changed workflow file is reached by no test. The new test reads every file, which would have switched that rule off. The planner now knows it as a scan: a change runs it, and an untested file still runs everything.

## What proves it

A second test plants lines that name the app and general ones, and only the first are found. The developer prompt was rendered before and after the change and compared.
