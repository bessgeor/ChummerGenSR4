## ADDED Requirements

### Requirement: Committed configurations carry their evidence
CI SHALL fail when a committed active configuration extends another prompt than the code's, has no evidence, was not better on development, was worse, not compared or compared incompletely on the test items, is not in the ledger with that test run, or was measured on test items that as many candidates as allowed had seen before; when its certificate, in its entry or in the certificate file, is missing, of another prompt, on a metric the job kind is not measured by or below its own rate; or when a certificate of a tuned prompt is committed that is not in use. A certificate issued later for the same configuration, on another run, metric or rate, SHALL pass, and so SHALL a ledger with any number of trials.

#### Scenario: Guidance changed by hand
- **WHEN** a pull request edits the guidance of a committed active configuration
- **THEN** CI fails, as the ledger holds no test run of that configuration
