## MODIFIED Requirements

### Requirement: The repair prompt names the source that may change
The repair, plan and subtask prompts SHALL describe the source copy's `Chummer/` and `Core/` as the app's C# source and `bin/data/` and `bin/lang/` as its data and translations, and the repair and subtask prompts SHALL say that only C# source under `Chummer/` or `Core/` may change. The repair prompt SHALL carry the prompt version `repair-v4`, and the attempt's record SHALL carry it.

#### Scenario: Repair prompt
- **WHEN** a repair attempt of a thread without fix changes starts
- **THEN** its prompt starts with `PROMPT_VERSION=repair-v4` and names `Chummer/` and `Core/` as the source that may change
