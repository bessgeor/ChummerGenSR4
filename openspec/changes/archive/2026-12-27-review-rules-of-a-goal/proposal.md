# A goal declares rules for the reviewer

Origin: explicit

## Why

A check proves what a program can compute. What it cannot see, a reviewer has to look for, and no reviewer was told. The coverage goal checks that every item has a declared case, not that an action of the capture tool really does what the case declares. The measure of the character model does not see what a callback without arguments does.

## What Changes

- A goal file may hold `rules`: a text, the files it is about, and whether it lasts after the goal.
- The program adds the rules of the files at hand to the prompt of every job that reviews a change, and to its developer's. The review itself stays as it is.
- The coverage goal and the character model's goal get one lasting rule each.

## Capabilities

### Modified Capabilities

- `goal-stage`: goals declare review rules.

## Impact

`repair/review-rules.ts` and `goal/rules-in-force.ts` are new. The prompts for goal steps, repairs, self-repairs, tools and abilities have new versions. The hash of a goal leaves its rules out, so this change ends no guard.
