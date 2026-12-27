# Design

## Decisions

- The fake is fixed, not the test's assertions: the order of the attempts is as the test expects also under load, only the check's answer was wrong.
- The fake host takes an optional function from a check's request to its answer. Tests that run one check at a time keep setting the one answer.

## Fixture and live evidence

Only tests change. Many runs at once on a busy machine are the evidence; no live run is needed.
