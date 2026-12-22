# Design

## Decisions

- **Look the window up in every attempt.** The session already does so between actions; only the attempts of one activation kept the first handle. Looking it up again is no repeat of the side: nothing has been captured or sent to the app yet.
- **The app's exit stays a failure.** The lookup throws when the process has exited or shows no window for its time limit, and that failure is not repeated.

## Risks

- That the app replaced its window is inferred: the failure said that the window was gone, and Windows logged no crash at that time. If the app had exited instead, the side now fails with a reason that gives its exit code.
