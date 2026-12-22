# Design

## Decisions

- **Ask who holds the foreground.** The earlier rule kept every lost foreground as a failure because the app can cause one itself. The process of the foreground window tells the two apart. No foreground window at all occurs while another program opens or closes one, so it counts as outside the app.
- **A crashed app is not an interruption.** The process of a window that no longer exists cannot be compared, and Windows shows crash and hang dialogs from its own processes, so those states are asked for first.
- **Same limits as for the pointer.** The three repeats are shared, and the wait before each gives the other program time to finish.

## Risks

- A program that takes the foreground all the time still fails the side after three repeats.
