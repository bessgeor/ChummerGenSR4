# Work beside a new loop's first thread

Origin: explicit

## Why

The work beside the threads starts from the loop's last ended thread. A new loop has none until its first one ends. After a
restart that takes every picture anew that is about 8.5 hours, in which the PC and the subscription stand idle although
tools, retros and open proposals wait.

## What Changes

- Until the loop has ended a thread of its own, the supervisor starts from the thread that ended last in the other loops of
  the folder.
- From such a thread it builds tools, runs retros, opens approved abilities and revises open proposals.
- It plans no new ability from it.

## Impact

- Affected spec: `self-repair`.
- `workflow/src/loop-driver/`, `workflow/src/self/develop-ability.ts`. Nothing that judges a change is touched.
- Takes effect after a restart of the loop's supervisor.
