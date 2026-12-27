# The app's tests may not run a smaller share of its library

Origin: explicit

## Why

The goals move much of the app's library. The only rule for its C# tests is that their number may not shrink, and the tests that plans name have to stay. A change can still leave a method that was tested without any test, and nobody notices.

## What Changes

- **BREAKING** for judging, stricter: CI measures with coverlet which share of the library's code lines the app's tests run, before a pull request and with it. It fails when the share gets smaller. The person chose this over a check method by method.
- It names the methods that lost their tests, as a hint. A method that moved to another class or takes other parameters is recognised, and one that is gone is not named.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: what CI asks of the app's tests.

## Impact

- CI's job `dotnet`, `ci/app-reach.sh` and `ci/app-reach.mjs`. Coverlet (MIT) is installed on CI's machine for the job and is in no project file, so no other machine gets it.
- It runs only when `Chummer/`, `Core/` or `tests/` changed.
