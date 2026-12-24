## MODIFIED Requirements

### Requirement: Known differences are still found
For a proposal, and for every change of the parity tools, CI SHALL run the capture runner's session, normalisations and comparison and the comparer on windows of a stand-in app that differ in one known way each, with the runner's own threshold, and SHALL fail unless each difference is reported and two starts of the same window show none. The known differences SHALL include single changed characters, for the comparison also in an image of 3840 x 2160 pixels. It SHALL likewise fail when the triage's retake or the widening drops, or takes for a match, a known difference of captured images.

#### Scenario: A mask that hides too much
- **WHEN** a change of the capture runner also hides a time that is not the current one
- **THEN** the known differences fail
