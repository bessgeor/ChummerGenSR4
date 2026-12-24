# Design

## No allowance instead of a smaller one

A share of the window grows with the window, and a fixed number of pixels still hides something: "." and "," differ in one or two pixels. What once needed the allowance (pointer, text cursor, clocks, focus marks, windows of other programs) is made equal or repeated before the comparison since the changes `steady-captures`, `refuse-foreign-dialogs` and the later ones. A difference one case shows is captured again by the triage's retake before anyone works on it, so a rare leftover costs a capture and hides nothing.

All 7,084 pairs of captures that passed on the owner's desktop from 22 to 24 December (1,108 runs, 1280 x 760 the usual window) are identical in every pixel, so the allowance hid nothing there and removing it fails none of them. The smallest difference of a text among the failing pairs was one digit of a clock: 42 pixels, where 38 passed.

`--threshold` stays for a run that wants an allowance.

## Nine decimals

The capture runner and the comparer round the recorded share to the same number of decimals. With six, one pixel of a window above two million pixels is recorded as 0. With nine it stays above zero for any window. The comparer refuses a failing row whose recorded share is not the one it computes, so a run recorded by the earlier runner has to be captured again to be compared again.
