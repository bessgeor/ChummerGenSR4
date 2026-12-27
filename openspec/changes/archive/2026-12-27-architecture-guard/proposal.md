# CI holds every change to the goals that were met

## Why

A goal is measured only while a thread works toward it. Once it is met, a later change can bring the forbidden code back and nobody notices. The record of a met goal says since the last changes which goals have to stay true, and nothing reads it yet.

## What Changes

- **BREAKING** for judging, stricter: CI's job for the app measures the build for each met goal that is measured on the compiled library, and fails when one use of a forbidden namespace is back or the library targets another framework. That holds for the loop's pull requests and ours.
- A record whose goal changed or is gone fails, too. To work toward a goal again, its record has to be deleted in the same pull request.
- The pull request that brings a record is measured before it is merged.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: what a met goal asks of later changes.

## Impact

- `workflow/src/goal/guarded-goals.ts`, `check-guarded.ts`, the job `dotnet` in CI and its plan. No goal is met yet, so nothing fails today and CI takes no longer.
