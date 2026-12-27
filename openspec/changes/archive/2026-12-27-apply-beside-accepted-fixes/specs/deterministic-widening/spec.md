## MODIFIED Requirements

### Requirement: The widened candidate is the accepted source plus the patch
The widened source SHALL be a git worktree in `widening/<cluster>/attempt-<n>/source/` of the thread's folder on the branch `workflow/<thread>/widening/<cluster>/attempt-<n>`, started at the accepted commit: the accepted branch's commit after a promotion, else the thread's source commit. A source commit or accepted commit without `Chummer/` or `Core/` SHALL be a setup error, since the candidate cannot be built without it, and a passed attempt whose archive names no attempt commit SHALL be a setup error. What the attempt commit changed against its parent SHALL be merged onto the accepted commit by git's three-way merge, with no line-ending conversion changing a byte, and put into the worktree without a commit. A conflict (the same or adjoining lines changed on both sides, a file added on both, or deleted on one and changed on the other) SHALL reject the attempt at stage `apply` naming each such file. A merge that leaves the accepted commit's tree as it is SHALL reject it at stage `apply` too, since the accepted source already holds the patch. Every level SHALL then judge the merged source like any other. The widened worktree SHALL be built with the candidate build script through the host runner's CPU pool into the thread's folder, never into `bin/` or `out/candidate/`; exit 1 SHALL reject the attempt at stage `build` and any other non-zero status SHALL be a setup error.

#### Scenario: Accepted source without the class library
- **WHEN** the accepted commit holds `Chummer/` but no `Core/`
- **THEN** preparing the widened source ends with a setup error naming `Core/`, and nothing is built or captured

#### Scenario: An earlier promotion changed the same file
- **WHEN** an attempt commit changes line 16 of a file and an attempt promoted earlier in the thread changed line 3 of it
- **THEN** the widened source holds both changes, and the attempt is promoted when that source passes every level

#### Scenario: An earlier promotion changed the same lines
- **WHEN** an attempt commit changes a line of `Chummer/frmCreate.cs` that an attempt promoted earlier in the thread changed otherwise
- **THEN** the attempt is rejected at stage `apply` naming `Chummer/frmCreate.cs`, and nothing is built or captured for it

#### Scenario: An earlier promotion made the same change
- **WHEN** an attempt commit changes exactly what an attempt promoted earlier in the thread changed
- **THEN** the attempt is rejected at stage `apply` as already in the accepted source, and nothing is built or captured for it

#### Scenario: The widened source does not build
- **WHEN** the build script exits with 1 for the widened worktree
- **THEN** the attempt is rejected at stage `build` and no level runs
