## ADDED Requirements

### Requirement: The loop revises its open proposals of tools
While the pull request of a tool is open and its branch holds what the loop pushed, the loop SHALL revise it beside its threads, before it builds another tool, when CI's `gate` failed on it or a member of the repository wrote under it. What a revision is told, starts from and has to keep, and how often it is made, SHALL be as for an ability, but for the trial and the window tests, which a tool has none of. It SHALL keep the tool's plan, pass the rules for proposals, the review and the checks, and be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. One that changes nothing SHALL leave the pull request as it is.

#### Scenario: A reviewer names a flaw
- **WHEN** a member of the repository comments on the open pull request of a tool
- **THEN** the loop's developer and reviewer are given the comment, and a commit that answers it is pushed to the same pull request

#### Scenario: The comment was answered
- **WHEN** a revision for a comment was pushed, or changed nothing, and nobody wrote since
- **THEN** no further revision starts for that comment

#### Scenario: A push that failed
- **WHEN** a revision was made and GitHub could not be reached
- **THEN** it is pushed later without new work
