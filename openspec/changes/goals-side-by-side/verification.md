# Verification

- The type check and the tests of the loop, its supervisor, the goals and the options pass on Linux, but for those that fail there on master, too.
- With real git: a clone is made with the origin and the author of the loop's folder, takes in a commit of the default branch, installs packages only when they changed, and stays as it was after a conflict.
- With scripted loops: a goal's loop goes on a thread at a time; no goal starts between two threads or while memory is short; a goal that the loop may have chosen meanwhile stays the loop's; three failures end the tries.
- Not checked: a real second loop on Windows. No repository has two goals that are ready at the same time yet.
