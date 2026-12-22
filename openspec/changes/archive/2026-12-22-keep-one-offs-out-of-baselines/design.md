# Design

## Decisions

- **The finding names the row.** It is the only place that says which of up to three retakes cleared which capture. The accepted state takes the rows from the findings.
- **Only those rows.** A retake captures every selected capture of every selected case and can hold a one-off that no finding lists. The level's own row for such a capture is within the threshold and stays the baseline.

## Risks

A capture that shows the current time and has an unfixed difference besides can match neither the canonical capture nor a baseline of another minute. A patch that does not fix that difference is still rejected for it.
