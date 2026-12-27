# Design

## Decisions

- **A file, like a goal.** The values are data a person owns. A JSON file beside `workflow/goals/` can be read without the program and reviewed in a pull request.
- **Read once, when the program starts.** The values were constants of modules, used by many others. A module that reads the file when it is loaded keeps every one of them a constant, so no function gets a new argument. A file that cannot be read or does not match its schema ends the program with a setup error before anything runs.
- **Beside the program.** The adapter is found from the program's own place, not from the working folder, because the program and the repository are one checkout today. When the program moves out, the repository it works on names its adapter.
- **A strict schema.** An unknown value is refused. The adapter holds names and places only; a description of the app, which would reach prompts, is not part of this change.
- **Out of the loop's reach.** Several values decide what is compared: the original's folder, the compiled folders, the windows that count as outside. The loop's reach is a list of files it may change, and neither file is on it; a test keeps it so.
- **What stays for later changes.** The app's description in the prompts, the facts read from a character file, the forms of the two modes, the language strings' reader, and the values in the capture tools and the build script. A change of the capture tools makes every case be captured again, so those values move together, once.

## What proves it

Tests compare each value the program derives with what it was before, and the unchanged tests of the workflow still name the old values in their own words. The canonical executable is not started, built or touched by this change.
