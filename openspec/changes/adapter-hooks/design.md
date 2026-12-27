# Design

## Decisions

- **Values where a value can say it, code where it cannot.** The forms, the language call and the save proof are data, so they go into the adapter. Reading a character file takes code, so the reader stays code. There is one app, so it is imported directly; a way to choose among readers can come with a second app.
- **The save proof keeps its meaning.** Its actions are case file actions, checked with the schema the discovery registry uses. The adapter refuses a scenario that does not save and reopen the file or that does not end with a capture, since such a scenario would prove nothing.
- **No import cycle.** Nearly every file loads the adapter, so it may import only files that do not load it. The registry's schema reaches the case plan, the job schemas, the generated case schema and the setup error, and none of them loads the adapter.
- **The reader stays in `discovery/`.** The prompts of self repairs and abilities list the files the loop may repair by path, and the reader is one of them. A move would change both prompts, so it waits for a change that raises their versions anyway. The facts' schema is unchanged, so sealed contexts and frozen datasets still match.
- **The modes stay.** `build` and `career` are part of the case files' contract and of recorded runs. Only the forms they open move.

## What proves it

A script rendered the discovery, diagnosis, repair, plan, subtask and tuning prompts from the source before the adapter's description (6b2db3a) and from this change, with the same stand-in inputs, and compared the texts. A committed test holds the values and the sentences.
