# Verification

- Before the change, two processes that add and remove worktrees and a third that reads failed within 45 s with `could not create directory`, `is not a working tree`, `Directory not empty` and, in a fetch, `bad object worktrees/…/HEAD`.
- With it, two processes with 692 worktrees and a third with 111 rounds of fetch, checkout, commit, rebase, merge and push had no failure in 35 s (Linux, git 2.43).
- `beside-round.test.ts`: a process waits while another holds the lock, and goes on when that one is killed; a command that met a vanishing registration runs again, with the messages git gave here and on Windows.
- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
