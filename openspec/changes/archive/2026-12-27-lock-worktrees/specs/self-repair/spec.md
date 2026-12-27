## ADDED Requirements

### Requirement: Processes share the repository's worktrees
Of all processes of a checkout, one SHALL run `git worktree` commands at a time, and the others SHALL wait; a killed process SHALL hold nobody up. A fetch or checkout that fails on another worktree's registration SHALL run again.

#### Scenario: Both at once
- **WHEN** a thread lists the worktrees while the work beside it removes one
- **THEN** the thread waits for the removal and lists the rest
