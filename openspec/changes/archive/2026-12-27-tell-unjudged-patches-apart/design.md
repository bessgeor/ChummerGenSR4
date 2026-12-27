# Design

## Decisions

- **Only the prompt changes.** Which attempts are made and how they are judged stays as it is.
- **Only `deadline`.** A patch rejected by the guard, the build or a capture was judged. One that no longer applied ends the cluster's attempts, so no prompt shows it.
