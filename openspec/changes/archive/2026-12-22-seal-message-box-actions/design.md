# Design

## Context

`ContextActionSchema` parses the actions in a cluster's `context.json` and in a scenario job's context. The contracts generate `CaseActionSchema` from the case file's JSON schema.

## Decisions

- The sealed schema is a strict object over `CaseActionSchema.shape`, so a field added to the contract is accepted without a second edit. Adding only `button` would have left the copy that caused the failure.
- `type` stays any string, as before: contexts stored by earlier threads and frozen in eval datasets must still parse when an action type is retired.
- The fields keep the order they had, with `button` last: prompts print the parsed actions, so another order would change their text under an unchanged prompt version.
- Contexts stored with a field or button the contract later drops would no longer parse; such a contract change has to keep them readable here.
- The schema stays strict. Dropping unknown fields instead would hide an action the model should see.

## Evidence

Unit tests prove the schema and the sealing. That a run over the whole case file gets past diagnosis, only a live run can prove.
