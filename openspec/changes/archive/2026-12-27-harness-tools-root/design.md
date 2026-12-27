# Design

## Decisions

- **The project is always passed to the build script**, not only when it lies elsewhere, so that one way is used and tested. The script's default stays for `npm run build:candidate`.
- **Commands still run in the project's folder.** The tools take their relative paths from there, and each tool is started by its full path.
- **A goal's tests stay as they are.** They are built from the source tree of the step, and a goal names their projects.

## What proves it

Fixture tests prove which folder each path starts from. That the tools build and capture as before is proved by the next live round: the commands are the same but for `--project`. The canonical executable is only read, and the build script checks its hash before and after as before.
