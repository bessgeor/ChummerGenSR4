# Design

## Decisions

- **`/usage` of the CLI.** It costs no model call, uses the sign-in of the loop's jobs, and its report is short. The control request `get_usage` returns the same numbers among many internal fields. Both may change with the CLI, and a changed report counts as unknown. The program never reads the sign-in itself.
- **Weekly limits only**, the higher of all models and of one model: the owner's choice. The session's limit resets within hours, and a job that hits it waits.
- **Asked only when a day's tries are used up**, and once an hour at most. The answer goes to the log.
- **Unknown means limited.** A signed-out CLI, a changed report or no connection keeps today's behaviour.
- **Machine failures keep a limit.** The daily limit was all that stopped a failing desktop lane from repeating a revision every ten minutes, or a try after each thread.
- **In `workflow/src/self/`**, which no repair and no proposal of the loop may change.

## Risks

- Jobs run on the API first when it has credit; the subscription's use does not limit that cost. The limits on repetition do.
