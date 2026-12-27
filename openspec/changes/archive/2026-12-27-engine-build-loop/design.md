# Design

## Who decides what

GSD Path keeps the plan, the tasks' states and the folders, and lands the tasks. The harness starts its driver's actions
in order: `round` until a wave is done, its own checks, `review`, then the next wave, `fix-tasks` or `complete`. The order
is a LangGraph graph of five nodes. Each may run twice: a round takes up what is running, a wave with a proof is not
checked again, and GSD Path takes a repeated review or repair as the same one.

A wave starts only after the one before has passed. GSD Path would allow the next one earlier.

## The verdict as a review

Each task was reviewed before it landed. The plan says per wave whether the reviewer reads the combined change as well
(`full`) or only the checks decide (`verify-only`). GSD Path insists on `full` for the first wave. The reviewer gets the
wave as one task, with the same prompt as in a goal's step. For a wave that only checks decide, GSD Path starts no reviewer
and leaves the file to whoever runs its build, so the harness writes and commits it.

For the others GSD Path starts a command as the wave's reviewer and reads a file with a fixed form. The harness writes that file from the
result of its checks, under the commit that was checked. The command only copies the file for the commit named in its
brief, and fails when there is none, so a verdict cannot count for other code.

A refusal has to be laid to something, since GSD Path makes repair tasks from it that may change only the files of the
tasks it names. Tasks with a file that the refusal names are at fault, or else all of the wave. When there are several, the
success criteria they serve fail, not the tasks: then GSD Path writes one repair that may change the files of all of them,
instead of several that work on the same failure side by side.

A repair names no tests, cases or criteria. It gets those of the tasks it repairs.

## What tasks are measured against

A task of the second wave is measured against the result of the first, with its uses, test counts and named tests.
Otherwise a task that lowers nothing would pass on what the first wave did. A wave itself is compared with the accepted
source, as it is what gets published.

## Stops

- The harness stops: its tasks wait in GSD Path as questions. The next start answers them.
- A task's command is killed: GSD Path reports a failed try. The harness gives its folder up, and the next round starts it
  again from the harness's checkpoints. A task that is alone in its round works in the project's own folder, which holds
  nothing else then; there the harness goes back to the last commit.
- A check cannot run to its end, or the reviewer gives no answer: that is no verdict. The build ends without a result and
  checks again when it is started. After a disturbed capture only what needs the desktop runs again.
- A task runs out of rounds, or a wave out of reviews: the build ends with the reason. Planning anew is a later change.
- Anything else that GSD Path refuses is a setup error with its words.

## A graph inside a graph

LangGraph takes a graph that a node starts for a part of the outer one. When the node ran again, the inner graph went on
with its old end and ignored its new start, so a repeated check returned the old failure. The graphs of tasks, waves and
builds therefore run outside the caller's context, as the loop's threads do.
