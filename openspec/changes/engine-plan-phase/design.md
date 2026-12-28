# Design

- **GSD Path's planner, not a copy.** The prompt points to the package's own role and templates. What is ours stands under
  `LOCAL RULES` in the prompt: the size of a task, the three extra fields, the allowed folders. GSD Path would read such
  rules from the project's AGENTS.md, but the size changes with every slice, and a file that agents work on can change.
- **Only the plan is taken.** The planner writes into a copy of the project. The harness takes `PLAN.md` and the task files
  from it and nothing else, so a planner cannot change the approved intent.
- **The harness writes the checks.** It replaces each task's Verify and the plan's Project verify by its own. A plan can
  therefore not leave a check out.
- **Program first, then model.** Problems that a program finds go back to the planner without paying for a challenge.
  Three plans at most, because both plans of the comparison needed a second one.
- **Approval.** `gate-plan` and `approve-plan` of GSD Path run after the challenge. Its own pre-approval is not used: it
  covers only its quick lane of two tasks. The person's approval of the goal is compared before a plan is made and before
  it is approved.
- **The jobs keep their kinds** (`goal-plan`, `goal-challenge`) with their models and limits; their records carry the
  prompt version `slice-v1`.
