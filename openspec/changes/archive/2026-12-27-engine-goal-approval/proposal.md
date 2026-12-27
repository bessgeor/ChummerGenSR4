# Build only the goal that a person approved

Origin: explicit

## Why

A person approves each goal once, when its intent and decisions are final, and AI approves the plans after that. Today a
goal's file only says that somebody approved its measure. The intent and the decisions of the engine could change
afterwards, and the build would go on toward something that nobody approved.

## What Changes

- The approval in a goal's file can hold a fingerprint of the goal, its intent and its decisions.
- The build compares it before each wave and before the result counts. If anything changed, the build waits for a person
  and goes on, without repeating finished work, once the goal is approved again.

## Impact

- Area: what judges the work in the new engine. It adds a stop; no check gets weaker, and no prompt changes.
- The goals that exist keep their approval of the measure. It is no approval for the engine, which nothing starts yet.
- Showing a goal to a person and writing the approval come with the change that runs the phases before the plan.
