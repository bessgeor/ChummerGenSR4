# Design

## Decisions

- **A process of its own.** Reading the graphs' state is synchronous work that would hold up the loop's own, and an error or a full heap would end it. It runs below normal priority with a heap of at most 1 GB.
- **Tied by a channel.** The operating system closes the channel between the two when the loop's process ends, also when it is killed or its console window is closed. The dashboard ends on that, so no process ID is kept or searched for.
- **Started by the outermost process.** With `--self-repair` that is the supervisor, so the page stays while a failure is repaired or a review is waited for. A dashboard that crashed is started again with the loop's next process, and one whose program changed is replaced then.
- **It ends with a loop that ended normally.** The command would otherwise not return, or leave a process nobody sees. `npm run dashboard` shows an ended loop.
- **A port in use** is tried for 15 seconds, since the dashboard before it may still be ending. If another dashboard answers there it is left alone.

## What proves it

Tests start, crash and kill real processes, on Windows in CI. Only a live run shows closing the console window and the memory it takes beside a long loop's documents.
