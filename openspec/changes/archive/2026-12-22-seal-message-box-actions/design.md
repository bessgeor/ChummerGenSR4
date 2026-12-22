# Design

## Context

`ContextActionSchema` parses the actions in a cluster's `context.json` and in a scenario job's context. The contracts generate `CaseActionSchema` from the case file's JSON schema.

## Decisions

- The sealed schema is a strict object over `CaseActionSchema.shape`, so a field added to the contract is accepted without a second edit. Adding only `button` would have left the copy that caused the failure.
- `type` stays any string, as before: contexts stored by earlier threads and frozen in eval datasets must still parse when an action type is retired.
- The schema stays strict. Dropping unknown fields instead would hide an action the model should see.

## Evidence

Unit tests prove the schema and the sealing. That a run over the whole case file gets past diagnosis, only a live run can prove.
