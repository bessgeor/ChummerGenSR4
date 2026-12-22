# Design

## Context

Triage already retakes differences that one case shows before a model looks at them. Widening had no such step, though it captures far more screens and one difference is enough to discard a patch.

## Decisions

- **Retake with the widened build, both sides live.** The question is whether this patch shows the difference again. A cached canonical capture may be the odd one out, and a dialog that shows the current time matches only a capture of the same minute.
- **Up to three retakes, each only of the rows still in question.** A blinking text cursor is in one capture of two, and a dialog that shows the minute crosses one between the two sides in about one of three. One retake would leave the verdict to chance.
- **Judged against the accepted source too.** On a screen that already differs, a retake that shows just the old difference clears the one-off on top of it.
- **Targets are not retaken.** A capture of the cluster that still differs says that the patch does not fix it, and with a target the level fails whatever the others show.
- **At most 20 captures.** The recorded run had 2 in 325. Many differences at once are the patch's doing, and capturing them again would only delay the rejection.
- **The row stays a finding.** The attribution names what it was and the retake run. The next thread captures the merged source again and triages what it shows, so a difference that the patch brings only some of the time still has every later run to appear in.
- **A retake with execution failures decides nothing.** The level run itself was complete, so its verdict stands until a retake clears it. As an execution failure of the level it would end the loop for one lost capture.
- **Only matching rows of a retake become baselines.** A run captures every selected capture of every selected case, so it can hold a one-off that no finding names.

## Risks

A patch that brings a difference some of the time can pass. Before this change it could pass too, when the difference did not show in the level run; now it has to show in every one of four captures to be rejected. The finding on record and the next thread's captures are what is left to catch it.
