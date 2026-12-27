## ADDED Requirements

### Requirement: Tooling debt goes to a person as a pull request
For a retro that found tooling debt and is no trial, a supervised loop SHALL open one pull request in the harness's repository that adds an open change for each item. At most three SHALL wait for a person at a time. The loop SHALL NOT merge it and SHALL NOT build anything of it. A failure to publish SHALL be logged and tried again, and SHALL NOT count as published.

#### Scenario: Two items
- **WHEN** a retro found two items of tooling debt and one eval case
- **THEN** its pull request adds two open changes, each with a proposal that says its origin is evolution, and says nothing of the eval case

#### Scenario: Three wait
- **WHEN** three such pull requests are open and another retro found tooling debt
- **THEN** its pull request opens once one of the three was merged or closed

### Requirement: Debt that holds something private stays on the machine
The machine's paths SHALL be cut out of an item. An item that still holds something private or names the machine or its user SHALL NOT be published, and the pull request SHALL say how many items were left out.

#### Scenario: A finding with the machine's name
- **WHEN** one of two items names the machine
- **THEN** the pull request holds the other item and says that one stays on the machine

### Requirement: A retro knows what became of earlier debt
A retro SHALL be told for each earlier retro of its kind which items a person approved and refused, with the comment they gave. An item whose folder was not merged SHALL count as refused. A trial of the past SHALL NOT be told.

#### Scenario: A refusal with a reason
- **WHEN** a person closed the pull request with the comment that asking twice is fine
- **THEN** the next retro of the kind reads that the item was refused, and that comment
