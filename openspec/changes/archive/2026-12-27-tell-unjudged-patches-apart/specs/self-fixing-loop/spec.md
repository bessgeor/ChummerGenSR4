## MODIFIED Requirements

### Requirement: A next attempt sees the earlier attempts
A next attempt SHALL start from the thread's source snapshot like the first. Its prompt SHALL list every earlier attempt of the cluster as untrusted data: its number, whether repair or widening rejected it with the stage, the reason, and the patch text from its archive (empty without a patch, and cut after 20 000 characters with a note of the full length). The prompt SHALL forbid repeating a rejected patch, except one rejected at stage `deadline`, which was never judged. An archive without its `patch.diff` SHALL end the run with a setup error rather than count as a patch that was never made. The repair prompt version SHALL change with this section.

#### Scenario: Second attempt after a rejected check
- **WHEN** the second attempt of a cluster starts after the first changed `Chummer/frmCreate.cs` and was rejected at stage `check`
- **THEN** its prompt holds the first attempt's patch of `Chummer/frmCreate.cs`, the stage `check` and its reason
- **AND** its source copy does not hold the first attempt's change

#### Scenario: An earlier attempt that ran out of time
- **WHEN** an earlier attempt's build was still running at the deadline
- **THEN** the next prompt holds its patch and says that it may be used again, since nothing showed it to be wrong

#### Scenario: A very large earlier patch
- **WHEN** an earlier attempt was rejected at stage `patch` with a diff of more than 20 000 characters
- **THEN** the next prompt holds its first 20 000 characters and a note of how long the whole patch was

#### Scenario: An archive lost its patch
- **WHEN** a next attempt starts and an earlier attempt's archive folder holds no `patch.diff`
- **THEN** the run ends with a setup error naming the missing file, and the model job does not start
