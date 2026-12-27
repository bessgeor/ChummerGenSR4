# Design

## Decisions

- **Whole lines of the app, found anywhere in a line of the harness.** Samples stand in strings, with escaped quotation marks and line breaks, so the check undoes those and looks inside the line.
- **Only lines that are somebody's own count.** A line has at least 20 characters and names at least three things besides the language's words. Without that rule the first run found 871 lines, nearly all of them `using System;`, `return true;` or a tag of a comment.
- **The app's present code, not only its first version.** Its folders come from the adapter. Changes the harness made to the app are the app's too.
- **A job of its own.** The planner's tests run before every plan, and a failure there would hide every other result.
- **The list of exceptions is a file only a person changes.** `ci/` is outside the reach of the loop's repairs, proposals and abilities.

## Limits

- A sample that splits one line of the app over several strings, or renames one name in it, is not found.
- The app's texts (`bin/lang/`), data and project files are not compared.
- A change of the app can add a line that the harness already holds. The three names a line needs make that unlikely; the message names both places.
