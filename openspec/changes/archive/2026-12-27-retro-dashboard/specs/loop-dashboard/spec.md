## ADDED Requirements

### Requirement: The page shows costs and retros
The page SHALL show what the stored model jobs cost at API prices by goal, block and job kind, of all time or of the last days a person picks; for each job kind that ran, how many runs count and when its next retro is due; and the latest retros with their findings and the runs that show them. A cost that is not known SHALL be shown as missing, and the page SHALL say how many jobs a sum leaves out. A source that cannot be read SHALL be an error on the page, not an empty list.

#### Scenario: The last week
- **WHEN** a person picks the last 7 days
- **THEN** the costs are those of the jobs that finished in them, and the counts and retros stay as they are

#### Scenario: A job without a known cost
- **WHEN** one of six jobs of a kind has no known cost
- **THEN** the kind's sum is that of the other five and its row says that the cost of one is not known
