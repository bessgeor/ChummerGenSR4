# Design

- **Options, not a file.** The runner stays free of the adapter's format; the workflow already starts it with options.
  `workflow/src/steps/app-options.ts` builds them once for every caller.
- **No defaults.** A default would be an app's name in the tool again, and a forgotten option would capture the wrong app.
- **The hash stays pinned.** It is in the adapter, which the loop cannot change. A test compares it with `AGENTS.md` and
  the build script, which keeps its own values for now.
- **`GetString` in C#.** .NET has methods of that name, so in C# the naming test counts only the app's language class.
