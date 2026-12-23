## ADDED Requirements

### Requirement: A job the Claude API cannot run falls back to the subscription
A job on the Claude API SHALL run again on the Claude Code CLI under the subscription, within what is left of its time limit, when the API hits a usage or rate limit or cannot be used: no key, a refused key, no credit left, or an unreachable API. A request the API rejects as invalid for any other reason SHALL NOT fall back, and neither SHALL a refusal, a timeout, an answer that is not valid, or a writable job that already changed files.

#### Scenario: The account has no credit left
- **WHEN** the API rejects a job because the credit balance is too low
- **THEN** the job runs on the Claude Code CLI under the subscription

#### Scenario: The model is unknown
- **WHEN** the API rejects a job because it does not know the model
- **THEN** the job fails with `infra` and does not run again under the subscription
