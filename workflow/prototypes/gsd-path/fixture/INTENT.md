# Intent — tally week and budget

Lane: standard

Review panel: off

Finding skeptics: off

Surfaces: none

## Summary

tally only knows one total per project. A freelancer who bills weekly needs the hours of each ISO week, in a form that can be pasted into an invoice, and a warning before a project runs over its budget. This milestone adds `tally week` and `tally budget`, and makes bad input fail loudly instead of printing NaN.

## Problem

Weekly sums are made by hand from the log every Friday. A project went over its agreed hours unnoticed, and a typing error in the hours column gave an invoice of NaN hours.

## Users

One freelancer, technical, uses a terminal and Node 22. Invoices are written in Markdown or a spreadsheet.

## Success criteria

1. The file src/t001.txt exists.

## Edge coverage

| Edge | Criterion | Category | Disposition | Detail |
|------|-----------|----------|-------------|--------|
| E1 | SC1 | none | dismissed | no data shape |

## Prohibitions

| Prohibition | Criterion | Must not | Disposition | Detail |
|-------------|-----------|----------|-------------|--------|
| N1 | all | none | dismissed | affects nobody |

## Scope: in

- files

## Scope: out (vetoes)

- nothing else

## Constraints

- none

## Risks

- none

## Open questions

- None

## Corrections
