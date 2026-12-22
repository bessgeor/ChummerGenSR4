# Design

## Context

Triage already retakes differences that one case shows before a model looks at them. Widening had no such step, though it captures far more screens and one difference is enough to discard a patch.

## Decisions

- **Retake with the widened build, both sides live.** The question is whether this patch shows the difference again. A cached canonical capture may be the odd one out, and a dialog that shows the current time matches only a capture of the same minute.
- **Targets are not retaken.** A capture of the cluster that still differs says that the patch does not fix it, and with a target the level fails whatever the others show.
- **At most 20 captures.** The recorded run had 2 in 325. Many differences at once are the patch's doing, and capturing them again would only delay the rejection.
- **The row stays a finding.** The attribution names what it was and the retake run. The next thread captures the merged source again and triages what it shows, so a difference that the patch brings only some of the time still has every later run to appear in.
- **An execution failure in the retake is one of the level.** That is the rule for the baseline capture, and it keeps a failed capture from counting as a verdict on the patch.
- **The retakes join the baseline after a promotion.** They are newer rows of the same build.

## Risks

A patch that brings a difference some of the time can pass. Before this change it could pass too, when the difference did not show in the level run; now it has to show twice to be rejected. The finding on record and the next thread's captures are what is left to catch it.
