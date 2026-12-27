# Design

## What a proof is for

A proof belongs to a git tree, the content of all files, so one changed character needs another proof. The tree leaves out
the engine's own folder `.project/`: GSD Path writes its log there between the check and the landing. Files that git
ignores are left out too, as they never land. A new file that is not staged counts.

The harness computes the tree from the reviewed commit. GSD Path's check computes it from the files in the task's folder,
with the git settings that GSD Path itself lands with. So the two agree only when what lands is what was reviewed.

## Two kinds

`task` says that a task passed the quick checks and the review. `whole` says that everything passed on the combined
result. One never stands in for the other.

## The check in the task's file

The task's file is in the project's repository, so it must not name a path of the machine or of the harness. It runs what
the variable `HARNESS_CHECK` holds, which the harness gives the engine. Without the harness it fails. GSD Path also
demands that a check names one of the task's files, so the check does.

When a task shares a file with an earlier one, GSD Path runs the earlier task's check in the new task's folder too. That
now asks for the same proof, so it passes at once. What the earlier check would have tested is in the harness's own check,
which runs all quick tests for every task.

## The check of a wave

The tasks become one step from the accepted source to the combined result, with the tests, files and cases of all of them.
It runs through the phases that exist, `check`, `prove` and `widen`, without a review, since each task had its own. It
covers all tasks since the accepted source, so a second wave is not judged on top of an unproven first one.

Each phase is a checkpoint. Code that passed is not checked twice. A check that could not run, such as a disturbed
desktop, is told apart from one that failed, and runs again.

## Not yet

The build loop, which calls the wave's check, stops the next wave until it passed and has a failure repaired, is the next
change. Which checks a goal needs is declared in a later one; until then they are those of today's steps.
