# Verification

- The tests of the pools, the memory gate, the host runner, the agents and the composed workflow pass on Linux, but for the one of `agents.test.ts` that fails there on master, too. The type check passes.
- A new test lets another process hold places for builds and model jobs. The pool waits for them and gets them when that process is killed.
- Not checked: two loops side by side. Nothing starts a second one yet.
