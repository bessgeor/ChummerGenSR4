## MODIFIED Requirements

### Requirement: Model jobs run through one agent runner with typed failures
Every model job SHALL run through one agent runner that takes the job kind, its subject, a prompt, images, an output schema, a workspace (read-only, or writable for a repair job) and a time limit, and returns either the output validated against the schema with its usage and duration, or a failure of kind `invalid_output`, `refused`, `quota_exhausted`, `timeout` or `infra`. Output that is not valid JSON, does not match the schema or fails the job's semantic validation SHALL be `invalid_output` and SHALL NOT be used. When a read-only job on the Claude API or the Claude Code CLI gives an answer that is refused for its schema or that validation, the same backend SHALL ask it again with what was wrong, for at most three answers and within the job's time limit; a further run of the CLI that is stopped by the time limit or crashes SHALL leave the job `invalid_output`, and a writable job on the CLI SHALL NOT be asked again. A job that exceeds its time limit SHALL be stopped and SHALL be `timeout`; a CLI that cannot start or crashes, and a missing sign-in, SHALL be `infra`. Diagnosis jobs, grader jobs and eval-run jobs SHALL treat `timeout` like `infra`: the run ends with status 3 and stays resumable. A failure SHALL be `quota_exhausted` only when the provider reports HTTP status 429 or one of the subscription's own usage-limit messages; a failure that merely mentions a limit, a quota or a refused network connection SHALL be `infra`, and `refused` SHALL be a refusal by the model. The class SHALL be taken from the provider's own failure words (the failed turn's message, the CLI's error events and its standard error), never from the model's text or the contents of files in the stream, and the message of a failed turn SHALL NOT be replaced by the exit error that follows it. A read-only job SHALL NOT be able to write files, and no job SHALL be able to use the network beyond its model provider: a Claude job has no tool that runs commands, and a Codex job reads files with commands that its sandbox keeps from the network and, for a read-only job, from writing. A job log that cannot be created or written SHALL end the run with status 3 naming the file, after stopping the job. A usage count the provider does not report SHALL be recorded as unknown, never as zero, and a duration or cost below zero from the runner SHALL end the run with status 3 instead of being recorded.

#### Scenario: Output that does not match the schema
- **WHEN** a hypothesis job returns JSON without its `predictions`
- **THEN** the job fails with `invalid_output` and the cluster's diagnosis is failed with that kind

#### Scenario: Timeout
- **WHEN** a diagnosis job runs longer than its job kind's time limit
- **THEN** the job is stopped and fails with `timeout`, and the run ends with status 3 and prints the thread to resume

#### Scenario: A text that only mentions a limit
- **WHEN** a job fails with a message such as "Connection refused" or "limit reached in the parser" and no HTTP status 429
- **THEN** it fails with `infra`, not `refused` or `quota_exhausted`

#### Scenario: An answer that names something unknown
- **WHEN** a rank job on the Claude Code CLI names a case that is not in the case file, and names only known ones when asked again
- **THEN** the job succeeds with the second answer, and its usage and duration count both
