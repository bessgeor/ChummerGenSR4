# A contract for blocks around the engine

Origin: explicit

## Why

A goal is to name the blocks it runs with, and what belongs to one project is to live with that project. For that the
harness needs one way to find a block by its name and one way to run a block that is not its own code. This is the
first of ten changes. No goal and no loop uses a block through it yet.

## What Changes

- One JSON envelope with a version: what a block is asked, and what it answers.
- Blocks are looked up by name in three homes: the harness's core, a pack for one kind of project, and the project's
  own folder beside its adapter. The project's block wins over a pack's, and nothing can replace the review.
- A block of a pack or a project runs as a separate program with a time limit and without keys in its environment.
- The loop cannot change this code or its tests.

## Impact

- Area: only the harness (`workflow/`, `AGENTS.md`). No change to the app, to a prompt or to what judges the work.
- The list of variables that would bill a job, and the rule for names that hold a key, move to one place that the
  engine and the blocks share. What the engine's scripts see stays the same.
- Evidence: tests that start real programs as blocks, on Linux and in CI on Windows.
