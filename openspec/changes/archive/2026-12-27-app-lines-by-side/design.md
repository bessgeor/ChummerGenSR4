# Design

## Decisions

- **One list says what the harness is.** With two, a folder could be the harness's in one and unchecked in the other.
- **The list of exceptions stays, though empty**, so that a person can add one with its reason.
- **The records of the changes that moved the app's code quote it and are not looked through**, since they are on the project's side and stay with the app.

## What proves it

Tests plant a line on both sides of a made-up repository, and the check runs on this one. No live run is involved, and the canonical executable is not touched.
