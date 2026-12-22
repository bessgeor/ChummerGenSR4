# Design

## Decisions

- **Repeat the side, not the case or the run.** A side starts its own app on its own character copy, so it can start over without the other one. A level of 325 captures keeps the others.
- **Only the pointer.** It is moved by a person or a shaken desk and never by the app. A lost foreground can be the app's own doing and stays a failure.
- **Rest first.** A person who uses the mouse would stop each repeat; after 10 quiet seconds the app is started again. The wait and the repeats are bounded, so a person at work still ends in a failure.
- **Wait for the cursor instead of hiding it.** `GetGUIThreadInfo` reports whether the cursor is visible; hiding it would change the app's window or a setting of the user's Windows session. Just after it appears it stays for a whole blink time, which is longer than a capture takes.
- **Live retakes for the clock.** Both sides of a live capture show the same minute most of the time; three retakes leave a few percent. Fixing the app's clock would need a hook into both executables.

## Risks

- A patch that fixes a capture only sometimes passes when one of four captures matches. The levels after the narrow check capture it again.
