# parity-workflow Specification Delta

## ADDED Requirements

### Requirement: The processes of a machine share its pools

All workflow processes of a user on one machine SHALL together run at most as many model jobs as the model pool has places and as many local CPU-bound child processes as the CPU pool has, whatever folder each works in. A place SHALL end with the process that holds it. Work SHALL wait for its place before it waits for free memory.

#### Scenario: Two loops in two folders

- **WHEN** two processes that work in different folders build at the same time and the CPU pool has two places
- **THEN** at most two builds run, and a third waits for a place

#### Scenario: A process is killed

- **WHEN** a process that holds a place is killed
- **THEN** another process gets the place
