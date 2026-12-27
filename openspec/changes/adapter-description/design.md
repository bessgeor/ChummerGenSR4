# Design

## Decisions

- **The same text, letter for letter.** A prompt's version is a constant a person raises, and tunings and certificates name it. A changed letter with the same version would make records of two prompts look alike, and a raised version would make every tuning stale. So the adapter holds the words the prompts already used, and each sentence is put together to give the old line.
- **Words, not a template.** The adapter holds five short texts of one line each. Where a prompt breaks a line inside a phrase, the prompt says where, and the words still come from the adapter.
- **A person words it.** The description reaches every job, so it is where a hint about the app could enter a prompt. It stays in the file only a person changes, and its schema takes no further value.
- **What stays for the next change.** The words about character files, the two modes and their forms, and the facts read from a character file.

## What proves it

A script evaluated every changed prompt line before and after the change with the same stand-in values and compared the texts: the eight files gave the same text. A committed test compares the sentences with what they were, in two real prompts among them. Nothing was captured, and the canonical executable was not touched.
