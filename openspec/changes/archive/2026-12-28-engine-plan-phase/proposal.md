# Turn an approved goal into a checked plan

Origin: explicit

## Why

The harness can build a plan of GSD Path, but nothing writes one yet. GSD Path's planner cuts a goal into tasks that can
be built side by side, which ours does not. In a comparison both of its plans had flaws that our challenge job found, so
its plans need that job before anybody builds them.

## What Changes

- GSD Path's own planner, run as one of the harness's jobs, plans the next one to ten tasks of an approved goal.
- GSD Path's gate and the harness's rules for a task check the files. The harness writes its own checks into them.
- Another agent attacks the plan. Findings go back to the planner, up to three plans; a plan without findings is approved.
- No person approves a plan. A goal that nobody approved, or that changed after the approval, gets no plan.

## Impact

- Area: new prompts (the planner's rules and the attack on a plan), and what judges a plan. No existing prompt changes.
- Nothing starts it yet. The phases before the plan come with the next change.
