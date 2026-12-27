# Design

## Decisions

- **Decided by captures, not by patches.** A promotion runs all four levels, so the accepted build was compared in every case of the case file, with the thread's own threshold. Two patches that look alike prove nothing; captures that match do.
- **Every row, not the newest.** A capture can be taken at two levels and by later baseline captures. One that differed in any of them is not known to be solved, and neither is one without a row. A retake that cleared a one-off does not count: the cluster is then widened, which is never wrong.
- **Only after a promotion.** Before one, the accepted source is the one the difference was found on.
- **The last promoted fix covers.** The accepted build holds every fix promoted so far. The merge takes them in order and stops at the first that conflicts, so when the last one is merged they all are. When an earlier one solved the cluster and only the last conflicts, the cluster ends `merge_failed` too, which errs on the safe side.
- **No label.** "Promoted" would credit a patch nobody applied, and "rejected" is what is wrong today.

## Risks

- A cluster can now end `fixed` without its own patch being used. Its difference was compared with the released app, like that of any other fix, and the next round captures it again.
- A difference that shows only now and then may be missing in one capture. The retake before the diagnosis drops most of these, and the next round finds one that comes back.
- A cluster whose repair was rejected may still get a next attempt after another fix solved it. That costs model time, but claims nothing wrong; not changed here.
