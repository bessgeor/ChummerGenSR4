# Count single characters

## Why

Two captures passed when at most 0.00004 of their pixels differed: about 30 pixels at 1024 x 768 and 80 at 1920 x 1080. One changed letter or digit is often less, so the rewritten app could show "26" for "25" and match. The owner decided on 24 December: a single character matters.

## What Changes

- By default no pixel may differ, in a window of any size.
- The recorded difference is exact enough that one pixel of a large window is above zero.
- The known differences include single changed characters, also in an image of 3840 x 2160 pixels.

## Capabilities

### New Capabilities

### Modified Capabilities

- `visual-parity-capture`: a row passes only when no pixel differs, unless `--threshold` allows more.
- `self-repair`: the known differences include single characters.

## Impact

- `parity/src/Parity.Capture`, `Parity.Compare` and `Parity.Imaging`; the examples of the contracts.
- The runner's assemblies key the captures and the canonical cache, so the next new loop captures every case again on both sides, and thereby compares every accepted case under the new rule. A resumed thread that already built its tools ends with the old rule.
