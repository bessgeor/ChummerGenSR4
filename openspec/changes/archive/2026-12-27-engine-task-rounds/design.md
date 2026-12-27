# Design

## The work stays in the harness

The command per task could have run the rounds itself. It would then need its own copy of the model limits, the records,
the checkpoints and the user's sign-in, in a process that GSD Path started with a reduced environment. So the command only
asks the harness, over a local pipe (Windows) or socket, and waits. The harness has all of that already.

The connection says whether both sides live. When GSD Path or a person ends the command, the harness stops the work. When
the harness ends, the command writes the line that GSD Path takes for a question. GSD Path then keeps the task and its
folder, and does not count a try.

GSD Path starts a task that waited with the command it had before (seen in the test). So the command holds the name of a
file with the address, not the address itself, which changes with every start.

## The rounds

A task runs as a goal's step that starts at `develop`, with the plan its task file came from, and ends before `prove`. What
comes after belongs to the whole wave. It has a small LangGraph graph of its own, whose thread is the task, so a stopped
task repeats only the phase it was in. The caller gives the database: the dashboard lists the threads of the main one.

The same task can come back in three ways:

- on the same commit: it goes on, or hands over again what was finished;
- on another commit, because others landed meanwhile: git merges its work onto that commit and it is checked again. When
  the two clash, it starts over;
- after it was given up: it starts over.

## What reaches GSD Path

The change is written into the task's folder and not staged, as GSD Path demands. The engine's git gets the same settings
as the harness's own commands, so that it takes in the bytes that were reviewed, with their line ends.

## When the harness itself fails

An error that is not the change's fault leaves the task waiting, and the desk keeps the first one for the build loop, which
has to stop with it.

## Not yet

The loop that starts the engine, answers waiting tasks and adds up the model time of tasks side by side is a later change.
