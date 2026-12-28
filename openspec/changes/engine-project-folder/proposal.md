# Give each goal a folder of its own for GSD Path

Origin: explicit

## Why

The phases of GSD Path need a project that is started and tied to a branch. So far only tests made one.

## What Changes

- The harness makes a goal's folder from what the default branch of origin has, on a free branch of GSD Path's form, and
  has GSD Path start its records there.
- A folder that has started is used again as it is. One whose start was interrupted is made again, unless its branch has
  work.

## Impact

- Area: the engine. No prompt and no check of the work changes. Nothing calls it yet.
