## Why

An API account without credit rejects every request with status 400, the status of an invalid request. Invalid requests do not fall back to the subscription, because they fail the same way everywhere. So the first model job after the credit ran out stopped the whole run, although the subscription could have done it.

## What Changes

- A job the API rejects because the credit balance is too low runs again on the Claude Code CLI under the subscription. Other invalid requests still do not.

## Capabilities

### Modified Capabilities
- `discrepancy-diagnosis`: states when a job on the Claude API runs again under the subscription, with an empty credit balance among the reasons.

## Impact

`workflow/src/agents`. No change for a run whose API account has credit.
