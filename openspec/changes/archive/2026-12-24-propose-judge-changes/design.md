# Design

## Decisions

- **One place refuses the merge.** `gitHubHost.merge` looks up the pull request's branch and merges only `loop-fix/`, `loop-tuning/`, `loop-cases/` and `loop-self/`. A proposal is on `loop-proposal/`. No proposal or repair can change that file.
- **A stand-in app, not stored images.** Stored pairs would test only the comparer. Six of the December repairs were in how a window is captured, so the known differences start real windows and go through the runner's own session, normalisations and threshold. The windows hold what December's repairs were about: the current time, a list with times, a dialog, a text cursor.
- **Equal windows must match too.** A check that calls everything different would pass the known differences alone.
- **The loop's word is no evidence.** The pull request gives the effect (stricter, neutral, more forgiving) as the loop's own claim. CI repeats the check of the files and tests with the checker of the base branch, which the proposal cannot have changed.
- **C# tests run on the loop's machine without a window.** New tests of the tools go to `Parity.Tests`, and lines that show windows or send input are refused, because a person may be using the machine.
- **One proposal at a time.** While one is open the loop looks at no other failure.

## Risks

- The loop uses the owner's GitHub sign-in, so the refusal is the program's, not GitHub's.
- The known differences cover the kinds listed, not every difference there is, and not the runner's cache, repeats and report file. Each is clearly above the runner's threshold: on a large window one changed letter can be below it, as before this change.
- A fix that needs a changed contract, a new member in an existing fake, more than 900 lines or a test with a real window is still out of reach. By that, two or three of December's seven repairs of the judging code could have been proposed as they were made.
