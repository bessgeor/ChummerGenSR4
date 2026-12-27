# Design

- **States are worked out, not stored.** Only two facts are written down: the approval, by a person in the goal's file, and the record that it was met. A stored state could disagree with them.
- **The record holds the hash of the goal's whole file**, as the coverage goal's record on the PC does already. Any change, also of a note, makes it void. That is strict, and simple to check in CI.
- **The first thread that met the goal stays recorded.** Later threads find it met again, and a new record each time would open a pull request for each.
- **It goes last.** The guards will compare the default branch with the goal, so the record may arrive only after everything it was met with.
- **Whether a goal waits still follows the record on the PC.** The comparison after coverage needs the stored list of the original's methods, which the repository does not have. A machine that has only the repository's record therefore measures coverage once more.
- **A goal that is blocked** is no state yet. It comes with the guards that can block one, as does a guarded goal that becomes active again.
